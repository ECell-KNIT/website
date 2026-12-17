#!/bin/sh
set -eu
umask 077
while true; do
  target=$(date -d 'today 02:00' +%s)
  now=$(date +%s)
  if [ "$target" -le "$now" ]; then target=$(date -d 'tomorrow 02:00' +%s); fi
  sleep "$((target-now))"
  npm run cli -- backup --keep "${BACKUP_KEEP:-14}" && npm run cli -- maintenance || echo "Scheduled maintenance failed" >&2
done
