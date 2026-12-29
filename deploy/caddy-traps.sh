#!/bin/bash
# Sends junk paths of one or more Caddy sites to Periods, so bots get fake files there.
#   sudo bash caddy-traps.sh <periods binary> <periods address> <site> [<site> ...]
#   sudo bash caddy-traps.sh undo <backup file>
# It keeps a backup, reloads without a restart, and puts the old file back when any site changes
# its answer. Do not use it on sites that run PHP.
set -euo pipefail
C=${CADDYFILE:-/etc/caddy/Caddyfile}
reload() { if [ -n "${CADDY_RELOAD:-}" ]; then $CADDY_RELOAD; else systemctl reload caddy; fi; }
# As the caddy user, so log files never end up owned by root.
valid() { if [ -n "${CADDY_VALIDATE:-}" ]; then $CADDY_VALIDATE "$1"; else sudo -u caddy caddy validate --config "$1" --adapter caddyfile; fi; }
[ -n "${CADDYFILE:-}" ] || [ "$(id -u)" = 0 ] || { echo "Run this with sudo."; exit 1; }

if [ "${1:-}" = undo ]; then
  [ -s "${2:-}" ] || { echo "usage: caddy-traps.sh undo <backup file>"; exit 1; }
  valid "$2" > /dev/null 2>&1 || { echo "That backup is not a valid Caddyfile."; exit 1; }
  cat "$2" > "$C"; reload; echo "The old file is back."; exit 0
fi
[ $# -ge 3 ] || { sed -n '2,6p' "$0"; exit 1; }
BIN=$1 TO=$2; shift 2
curl -fs -m 10 -o /dev/null "http://$TO/api/v1/health" || { echo "Periods does not answer at $TO. Nothing was done."; exit 1; }
for s in "$@"; do
  curl -s -m 10 -H "Host: $s" "http://$TO/.env" | grep APP_NAME > /dev/null || { echo "Periods has no traps for $s. Add it to traps.sites first. Nothing was done."; exit 1; }
done

NEW=$(mktemp); trap 'rm -f "$NEW"' EXIT; chmod 644 "$NEW"
SNIPPET=$("$BIN" traps --caddy --to "$TO") python3 -I - "$C" "$@" > "$NEW" <<'PY'
import os, re, sys
lines = open(sys.argv[1]).read().split("\n")
want = set(sys.argv[2:])
if any(l.startswith("(periods_traps)") for l in lines):
    sys.exit("The traps are already in this Caddyfile. Nothing was done.")
out, first, found = [], None, set()
for l in lines:
    out.append(l)
    if l[:1].strip() and l[0] not in "#(}{" and l.rstrip().endswith("{"):
        hit = want & {re.sub(r"^https?://", "", a) for a in re.split(r"[,\s]+", l.rstrip()[:-1]) if a}
        if hit:
            first = len(out) - 1 if first is None else first
            found |= hit
            out.append("\timport periods_traps")
if found != want:
    sys.exit("Not in this Caddyfile: " + ", ".join(sorted(want - found)) + ". Nothing was done.")
print("\n".join(out[:first] + os.environ["SNIPPET"].split("\n") + [""] + out[first:]), end="")
PY
valid "$NEW" > /dev/null 2>&1 || { echo "Caddy does not accept the result. Nothing was done."; exit 1; }

SITES=$(grep -oE '^[a-zA-Z0-9][^{#]*\{' "$C" | tr -d '{' | tr ', ' '\n\n' | sed -E 's#^https?://##' | grep -E '\.[a-zA-Z]' | sort -u)
get() { curl -sk -m 15 ${CURL_ARGS:-} "$@"; }
codes() { for s in $SITES; do echo "$s $(get -o /dev/null -w '%{http_code}' "https://$s/" || true)"; done; for s in "$@"; do echo "$s page $(get "https://$s/" | sha256sum | cut -c1-16)"; done; }
echo "Checking $(echo "$SITES" | wc -l) sites before the change..."
BEFORE=$(codes "$@")
BACKUP=$C.bak-$(date +%Y%m%d-%H%M%S)
cp -p "$C" "$BACKUP"
restore() { echo "$1 Putting the old file back."; cat "$BACKUP" > "$C"; reload || true; exit 1; }
cat "$NEW" > "$C"
reload || restore "Caddy did not reload."
for try in 1 2 3; do sleep 3; AFTER=$(codes "$@"); [ "$BEFORE" = "$AFTER" ] && break; done
if [ "$BEFORE" != "$AFTER" ]; then
  diff <(echo "$BEFORE") <(echo "$AFTER") || true
  restore "Some sites answer differently."
fi
for s in "$@"; do get "https://$s/.env" | grep APP_NAME > /dev/null || restore "The trap on $s does not work."; done
echo "Done. All sites answer as before, and bots on $* now get fake files."
echo "To undo: sudo bash $0 undo $BACKUP"
