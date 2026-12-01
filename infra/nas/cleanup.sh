#!/usr/bin/env bash
# Free NAS disk space taken by Pretzuri leftovers. Dry run by default; --yes deletes.
#   bash infra/nas/cleanup.sh          # list what would be removed, with sizes
#   bash infra/nas/cleanup.sh --yes    # remove it (deploy-web.sh / deploy-worker.sh call this after every build)
# Touches ONLY Pretzuri's own leftovers:
#   - untagged images labelled org.pretzuri.project=pretzuri (old builds and multi-stage build stages)
#   - pretzuri-web / pretzuri-worker images with a tag other than dev / prod
#   - test reports copied into the NAS build folders (playwright-report, test-results, coverage)
# Images go through `docker rmi` without -f, so Docker refuses any image a container (even a stopped one) still uses.
# Never prunes and never touches other projects' images, or any data, volume or network.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/lib/project.sh"
YES=0
[ "${1:-}" = "--yes" ] && YES=1

nas_ssh "sh -s -- $YES" <<'REMOTE_SCRIPT'
set -eu
export PATH=$PATH:/usr/local/bin
YES="$1"
LABEL='org.pretzuri.project=pretzuri'
echo "==> /volume1 before: $(df -h /volume1 | awk 'NR==2 {print $3 " used, " $4 " free"}')"

IDS=$( {
  docker images -q -f dangling=true -f "label=$LABEL"
  docker images --format '{{.Repository}}:{{.Tag}} {{.ID}}' \
    | awk '$1 ~ /^pretzuri-(web|worker):/ && $1 !~ /:(dev|prod)$/ {print $2}'
} | sort -u)

echo "==> Pretzuri images to remove: $(echo "$IDS" | grep -c . || true)"
for ID in $IDS; do
  echo "    $ID $(docker inspect -f '{{.Created}}' "$ID" | cut -c1-16) $(docker inspect -f '{{.Size}}' "$ID" | awk '{printf "%.0f MB", $1/1048576}')"
  if [ "$YES" = 1 ]; then docker rmi "$ID" >/dev/null 2>&1 || echo "    kept $ID (still in use)"; fi
done

echo "==> Test leftovers in the NAS build folders:"
for B in /volume1/docker/pretzuri-dev /volume1/docker/pretzuri-prod; do
  for P in "$B/web/src/playwright-report" "$B/web/src/test-results" "$B/web/src/coverage" "$B/e2e/test-results"; do
    [ -e "$P" ] || continue
    echo "    $(du -sh "$P" 2>/dev/null | cut -f1) $P"
    if [ "$YES" = 1 ]; then rm -r -- "$P" 2>/dev/null || echo "    could not remove $P (owned by root, harmless)"; fi
  done
done

if [ "$YES" = 1 ]; then
  echo "==> /volume1 after:  $(df -h /volume1 | awk 'NR==2 {print $3 " used, " $4 " free"}')"
else
  echo "==> dry run, nothing removed. Re-run with --yes to delete."
fi
REMOTE_SCRIPT
