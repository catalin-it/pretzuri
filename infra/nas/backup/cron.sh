#!/bin/sh
# Daily loop of the pretzuri-prod-backup container: runs backup-prod.sh once a day at BACKUP_AT (HH:MM, local time
# from TZ; keep it between 01:00 and 02:59: 03:00-04:00 is skipped on the day summer time starts).
set -u
AT="${BACKUP_AT:-01:40}"
DIR=/volume1/docker/pretzuri-prod
echo "backup loop started, daily at $AT ($(date))"
while :; do
  now=$(date +%s)
  target=$(date -d "$(date +%Y-%m-%d) $AT" +%s)
  [ "$target" -le "$now" ] && target=$(date -d "$(date -d "@$((now + 86400))" +%Y-%m-%d) $AT" +%s)
  sleep $((target - now))
  sh "$DIR/backup/backup-prod.sh" > "$DIR/backup-state/last-run.log" 2>&1
  rc=$?
  cat "$DIR/backup-state/last-run.log"
  [ $rc -eq 0 ] || echo "backup run failed (rc=$rc)" >&2
  sleep 60
done
