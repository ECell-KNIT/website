#!/bin/sh
set -eu
umask 077
dir=${BACKUP_DIR:-./backups}
state="$dir/.nightly-state"

record() {
  printf '%s\n' "$1" > "$state.$$" && mv -f "$state.$$" "$state"
}

case "${1:-}" in
  --health)
    status=$(cat "$state") || exit 1
    case "$status" in
      pending|success) limit=108000 ;;
      running) limit=3600 ;;
      *) exit 1 ;;
    esac
    age=$(( $(date +%s) - $(stat -c %Y "$state") ))
    [ "$age" -ge 0 ] && [ "$age" -lt "$limit" ]
    exit $?
    ;;
  --once|"") ;;
  *) exit 2 ;;
esac

mkdir -p "$dir"
if [ ! -e "$state" ]; then record pending; fi
run_job() {
  record running || return 1
  stage=backup
  if npm run cli -- backup --keep "${BACKUP_KEEP:-14}"; then
    stage=maintenance
    if npm run cli -- maintenance; then
      record success || return 1
      return 0
    fi
  fi
  printf '{"time":"%s","level":"error","event":"nightly_failed","stage":"%s"}\n' "$(date -u +%FT%TZ)" "$stage" >&2
  record failed || return 1
  return 1
}

if [ "${1:-}" = --once ]; then run_job; exit $?; fi
while true; do
  target=$(date -d 'today 02:00' +%s)
  now=$(date +%s)
  if [ "$target" -le "$now" ]; then target=$(date -d 'tomorrow 02:00' +%s); fi
  sleep "$((target-now))"
  run_job || continue
done
