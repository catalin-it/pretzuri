#!/usr/bin/env bash
# Install / update the daily encrypted PROD backup (compose project pretzuri-prod-backup).
#   bash infra/nas/deploy-backup.sh            install the scripts, create the encryption config once, (re)start
# Creates once, on the NAS (never on the USB disk, never printed):
#   /volume1/docker/pretzuri-prod/backup-secrets/ (700): rclone.conf, data.pass, keys.pass (600)
#   two crypt remotes over /volumeUSB1/usbshare1-2/BACKUP/pretzuri-prod/{data,keys} with different random passwords.
# Show the passwords (to put them in a password manager) yourself, see infra/nas/README.md "Backups".
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
. "$(dirname "$0")/lib/project.sh"; nas_resolve prod
B="$NAS_BASE"
USB_DIR=/volumeUSB1/usbshare1-2/BACKUP/pretzuri-prod

nas_ssh "mkdir -p '$B/backup'"
nas_ssh "cat > '$B/backup/backup-prod.sh' && chmod 700 '$B/backup/backup-prod.sh'" < "$ROOT/infra/nas/backup-prod.sh"
nas_ssh "cat > '$B/backup/cron.sh' && chmod 700 '$B/backup/cron.sh'" < "$ROOT/infra/nas/backup/cron.sh"
nas_ssh "cat > '$B/backup/docker-compose.yml'" < "$ROOT/infra/nas/backup/docker-compose.yml"

nas_ssh "sh -s" <<REMOTE
set -eu
export PATH="\$PATH:/usr/local/bin"
umask 077
for d in backup-secrets backup-work backup-state; do mkdir -p '$B'/\$d; chmod 700 '$B'/\$d; done

# The USB folder: only when the disk is really mounted there (never inside an empty mount point).
awk '\$2 == "/volumeUSB1/usbshare1-2" && \$3 == "exfat" { ok = 1 } END { exit !ok }' /proc/mounts \
  || { echo "USB disk not mounted at /volumeUSB1/usbshare1-2" >&2; exit 1; }
mkdir -p '$USB_DIR/data' '$USB_DIR/keys'

S='$B/backup-secrets'
if [ ! -s "\$S/rclone.conf" ]; then
  gen() { head -c 48 /dev/urandom | base64 | tr -d '/+=\n' | cut -c1-40; }
  gen > "\$S/data.pass"; gen > "\$S/keys.pass"
  ob() { docker run --rm -i --network none rclone/rclone:1.76.1 obscure - < "\$1"; }
  {
    printf '[data]\ntype = crypt\nremote = %s/data\nfilename_encryption = standard\ndirectory_name_encryption = true\npassword = %s\n\n' '$USB_DIR' "\$(ob "\$S/data.pass")"
    printf '[keys]\ntype = crypt\nremote = %s/keys\nfilename_encryption = standard\ndirectory_name_encryption = true\npassword = %s\n' '$USB_DIR' "\$(ob "\$S/keys.pass")"
  } > "\$S/rclone.conf"
  chmod 600 "\$S"/*
  echo "encryption config created (passwords not shown)"
else
  echo "encryption config kept"
fi

cd '$B/backup'
docker compose -p pretzuri-prod-backup up -d --force-recreate
docker compose -p pretzuri-prod-backup ps
REMOTE
