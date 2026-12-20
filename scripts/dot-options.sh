#!/usr/bin/env bash
# Saves a choice made in the shell as the system installer's option (hoangducdt-dot: options.env, read
# back by its --repair / --resume / --config — audit 11 R1#11), as backup.sh set-repo does for BACKUP_REPO.
#   dot-options.sh set KEY=VALUE…   only DNS_* and LID_ACTION*; nothing when the installer has no
#                                   options.env (not installed by it). Others kept; a copy of the file
#                                   first (~/.local/state/hoangducdt/cfg-backups). All or nothing.
# Called by services/VpnExtra.qml (DNS for every connection) and services/Lid.qml (the lid).
set -euo pipefail

[ "${1:-}" = set ] || { echo "dùng: dot-options.sh set KEY=VALUE…" >&2; exit 2; }
shift
st="${XDG_STATE_HOME:-$HOME/.local/state}"
f="$st/hoangducdt-dot/options.env"
declare -A val=()
for kv in "$@"; do
    k=${kv%%=*} v=${kv#*=}
    [ "$k" != "$kv" ] || { echo "dot-options: cần KEY=VALUE: $kv" >&2; exit 2; }
    case "$k" in DNS_PROVIDER|DNS_FALLBACK|DNS_IPV4|DNS_IPV6|DNS_OVER_TLS|LID_ACTION|LID_ACTION_AC) ;;
        *) echo "dot-options: khoá không được phép: $k" >&2; exit 2 ;; esac
    [[ "$v" =~ ^[A-Za-z0-9.:,#_-]*$ ]] || { echo "dot-options: giá trị không hợp lệ: $k" >&2; exit 2; }
    val[$k]=$v
done
[ -f "$f" ] || exit 0
mkdir -p "$st/hoangducdt/cfg-backups"
cp -p -- "$f" "$st/hoangducdt/cfg-backups/options.env.$(date +%Y%m%d-%H%M%S)"
tmp="$(mktemp "$st/hoangducdt-dot/.options.XXXXXX")"
trap 'rm -f -- "$tmp"' EXIT
while IFS= read -r line || [ -n "$line" ]; do
    k=${line%%=*}
    [ -n "${val[$k]+x}" ] || printf '%s\n' "$line"
done < "$f" > "$tmp"
for k in "${!val[@]}"; do printf '%s=%q\n' "$k" "${val[$k]}"; done >> "$tmp"
chmod 600 "$tmp"
mv -f -- "$tmp" "$f"
