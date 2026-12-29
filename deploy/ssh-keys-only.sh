#!/bin/bash
# Turns off password logins over SSH, so bots have nothing left to guess. Keys keep working.
#   sudo bash ssh-keys-only.sh          and later, if needed:   sudo bash ssh-keys-only.sh undo
# Open sessions stay open. Unless you confirm that a new login works, it undoes itself after five
# minutes, even when this terminal is gone.
set -euo pipefail
F=/etc/ssh/sshd_config.d/00-keys-only.conf
RELOAD='systemctl reload ssh 2>/dev/null || systemctl reload sshd'
[ "$(id -u)" = 0 ] || { echo "Run this with sudo."; exit 1; }
back() { rm -f "$F"; sh -c "$RELOAD"; systemctl stop ssh-keys-undo.timer 2>/dev/null || true; echo "Undone. Passwords work as before."; }
[ "${1:-}" = undo ] && { back; exit 0; }

U=${SUDO_USER:-}
[ -n "$U" ] && [ "$U" != root ] || { echo "Run it with sudo from your normal user."; exit 1; }
grep -qE '^(ssh-|ecdsa-|sk-)' "$(getent passwd "$U" | cut -d: -f6)/.ssh/authorized_keys" 2>/dev/null || { echo "$U has no SSH key here, so this would lock you out. Nothing was done."; exit 1; }
grep -qE '^Include /etc/ssh/sshd_config.d/' /etc/ssh/sshd_config || { echo "This SSH setup does not read $F. Nothing was done."; exit 1; }
# Newer versions of sshd print these names with capitals, older ones without. The answer is read
# in full first, because with pipefail a grep that stops early counts as a failure.
has() { local all; all=$(sshd -T) || return 1; grep -qix "$1" <<< "$all"; }
if has 'passwordauthentication no' && has 'kbdinteractiveauthentication no'; then echo "Passwords are already off."; exit 0; fi

# The first value wins in sshd, and 00 sorts before every other file.
printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\n' > "$F"
chmod 644 "$F"
if ! sshd -t || ! has 'passwordauthentication no' || ! has 'kbdinteractiveauthentication no' || ! has 'pubkeyauthentication yes'; then rm -f "$F"; echo "SSH does not accept this. Nothing was changed."; exit 1; fi
systemctl reset-failed ssh-keys-undo.service 2>/dev/null || true
systemd-run --quiet --unit=ssh-keys-undo --on-active=5min /bin/sh -c "rm -f $F; $RELOAD" || { rm -f "$F"; echo "Could not set the safety timer. Nothing was changed."; exit 1; }
sh -c "$RELOAD" || { back; exit 1; }

echo "Passwords are off for now. KEEP THIS TERMINAL OPEN."
echo "Open a second terminal and log in as you always do."
A=no; read -r -t 280 -p "Did the new login work? Type yes: " A || true
echo
if [ "$A" = yes ]; then systemctl stop ssh-keys-undo.timer; echo "Done. Only keys work now. To undo: sudo bash $0 undo"; else back; fi
