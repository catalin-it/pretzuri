#!/bin/sh
# PROD backup to the NAS USB disk, ENCRYPTED (rclone crypt). Runs daily in the pretzuri-prod-backup container
# (infra/nas/backup/cron.sh) or by hand with the same mechanism:
#   ssh pretzuri-nas '/usr/local/bin/docker exec pretzuri-prod-backup-cron-1 sh /volume1/docker/pretzuri-prod/backup/backup-prod.sh'
#
# One archive per remote and run (USB folder BACKUP/pretzuri-prod/, exFAT: no permissions, so only encrypted data
# lands there; its 8 MB clusters make every file and folder take >= 8 MB, so never copy many small files there):
#   data:<TS>.tar   db.dump (pg_dump custom format of the postgres database)
#   keys:<TS>.tar   supabase/.env, web/*.env, worker/*.env (JWT secret, VAULT_ENC_KEY, API keys)
# Product images (storage bucket product-images) are NOT backed up: they are a cache the worker downloads again
# from the shops' feeds. A new storage bucket makes the backup fail until it is added here.
# `data` and `keys` are two crypt remotes with DIFFERENT random passwords (backup-secrets/rclone.conf, created by
# infra/nas/deploy-backup.sh; never on the USB disk, never printed). Retention on the USB: 90 days.
# Plain-text copies exist only in backup-work/<TS>/ (dir 700) during the run and are deleted at the end.
# Any error: exit code != 0, message on stderr (docker logs pretzuri-prod-backup-cron-1, backup-state/last-run.log).
set -eu
export PATH="$PATH:/usr/local/bin"
export HOME="${HOME:-/tmp}"
BASE=/volume1/docker/pretzuri-prod
SB="$BASE/supabase"
SECRETS="$BASE/backup-secrets"
WORK_ROOT="$BASE/backup-work"
STATE="$BASE/backup-state"
USB_ROOT=/volumeUSB1/usbshare1-2
USB_DIR="$USB_ROOT/BACKUP/pretzuri-prod"
DB_CONTAINER=pretzuri-prod-db-1
RCLONE_IMAGE=rclone/rclone:1.76.1
KEEP=90d
TS="$(date -u +%Y%m%dT%H%M%SZ)"
WORK="$WORK_ROOT/$TS"
UIDGID="$(id -u):$(id -g)"

umask 077
mkdir -p "$WORK_ROOT" "$STATE"; chmod 700 "$WORK_ROOT" "$STATE"
trap 'rc=$?; rm -rf "$WORK"; [ $rc -ne 0 ] && echo "backup FAILED (rc=$rc) $TS" >&2; exit $rc' EXIT

# rclone in a throw-away container: no network, sees only this project's folder and its USB folder. Memory: Go heap
# capped by GOMEMLIMIT, no docker --memory: on the NAS kernel the dirty page cache of the slow USB writes is charged
# to the container cgroup and a 512-768 MB limit got rclone OOM-killed (cache 786 MB, rss 0).
# --mount (not -v) for the USB folder: it fails if the folder is missing instead of creating an empty one.
rc() {
  docker run --rm -i --user "$UIDGID" --network none -e HOME=/tmp -e GOMEMLIMIT=400MiB \
    -v "$BASE:$BASE" -v "$SECRETS:/config/rclone:ro" \
    --mount "type=bind,source=$USB_DIR,target=$USB_DIR" \
    "$RCLONE_IMAGE" --config /config/rclone/rclone.conf --cache-dir /tmp "$@"
}

# 1. USB disk mounted (exFAT, at the expected place) and writable, seen from a fresh container (never a stale
#    bind mount, never an empty mount point).
[ -s "$SECRETS/rclone.conf" ] || { echo "missing $SECRETS/rclone.conf (run infra/nas/deploy-backup.sh)" >&2; exit 1; }
docker run --rm --user "$UIDGID" --network none --entrypoint sh \
  --mount "type=bind,source=$USB_DIR,target=$USB_DIR" "$RCLONE_IMAGE" -c "
    awk -v d='$USB_DIR' '\$2 == d && \$3 == \"exfat\" { ok = 1 } END { exit !ok }' /proc/mounts \
      || { echo 'USB disk not mounted at $USB_DIR' >&2; exit 1; }
    p='$USB_DIR/.write-test-$TS'; echo ok > \"\$p\" && rm -f \"\$p\" || { echo 'USB disk not writable' >&2; exit 1; }
  " || { echo "USB check failed: is the disk plugged in and mounted?" >&2; exit 1; }

# 2. Storage holds only the product image cache; anything else must be added to the backup first.
for b in "$SB"/volumes/storage/stub/stub/*; do
  [ -e "$b" ] || continue
  [ "$(basename "$b")" = product-images ] || { echo "storage bucket $(basename "$b") is not backed up: add it to backup-prod.sh" >&2; exit 1; }
done

mkdir -p "$WORK/db" "$WORK/keys" "$WORK/up-data" "$WORK/up-keys"; chmod -R 700 "$WORK"

# 3. Database dump -> one tar -> encrypted copy -> verify.
docker exec "$DB_CONTAINER" pg_dump -U postgres -d postgres -Fc --no-owner > "$WORK/db/db.dump"
[ -s "$WORK/db/db.dump" ] || { echo "empty dump" >&2; exit 1; }
tar -C "$WORK/db" -cf "$WORK/up-data/$TS.tar" db.dump
rc copy "$WORK/up-data" data:
rc cryptcheck "$WORK/up-data" data: --one-way

# 4. Secrets (separate remote, separate password) -> one tar -> verify.
cp "$SB/.env" "$WORK/keys/supabase.env"
for f in "$BASE"/web/*.env "$BASE"/worker/*.env; do
  [ -f "$f" ] && cp "$f" "$WORK/keys/$(basename "$(dirname "$f")")-$(basename "$f")"
done
tar -C "$WORK/keys" -cf "$WORK/up-keys/$TS.tar" .
rc copy "$WORK/up-keys" keys:
rc cryptcheck "$WORK/up-keys" keys: --one-way

# 5. Retention: 90 days (archives are written fresh, mtime = run time).
for r in data: keys:; do
  rc delete "$r" --min-age "$KEEP"
  rc rmdirs "$r" --leave-root
done

date -u +%Y-%m-%dT%H:%M:%SZ > "$STATE/last-ok"
echo "backup ok: $TS (data $(du -h "$WORK/up-data/$TS.tar" | cut -f1), keys $(ls "$WORK/keys" | wc -l) files, encrypted on $USB_DIR)"
