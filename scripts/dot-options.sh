#!/usr/bin/env bash
set -euo pipefail

[ "${1:-}" = set ] || { echo "dùng: dot-options.sh set KEY=VALUE…" >&2; exit 2; }
shift
st="${XDG_STATE_HOME:-$HOME/.local/state}"
f="$st/hoangducdt-dot/options.env"
declare -A val=() put=()
for kv in "$@"; do
    k=${kv%%=*} v=${kv#*=}
    [ "$k" != "$kv" ] || { echo "dot-options: cần KEY=VALUE: $kv" >&2; exit 2; }
    ok='^[A-Za-z0-9.:,#_-]*$'
    case "$k" in
        DNS_PROVIDER|DNS_FALLBACK|DNS_IPV4|DNS_IPV6|DNS_OVER_TLS|LID_ACTION|LID_ACTION_AC) ;;
        ONEDRIVE_DIR|GDRIVE_DIR|DOCKER_DIR) ok='^(/[^[:cntrl:]]*)?$' ;;
        *) echo "dot-options: khoá không được phép: $k" >&2; exit 2 ;;
    esac
    [[ "$v" =~ $ok ]] || { echo "dot-options: giá trị không hợp lệ: $k" >&2; exit 2; }
    val[$k]=$v
done
[ -f "$f" ] || exit 0
exec 9> "$st/hoangducdt-dot/.options.lock"
flock -w 10 9 || { echo "dot-options: tệp đang được ghi" >&2; exit 4; }
tmp="$(mktemp "$st/hoangducdt-dot/.options.XXXXXX")"
trap 'rm -f -- "$tmp"' EXIT
while IFS= read -r line || [ -n "$line" ]; do
    k=${line%%=*}
    if [[ "$k" =~ ^[A-Z][A-Z0-9_]*$ ]] && [ -n "${val[$k]+x}" ]; then
        [ -n "${put[$k]+x}" ] || printf '%s=%q\n' "$k" "${val[$k]}"
        put[$k]=1
    else printf '%s\n' "$line"; fi
done < "$f" > "$tmp"
for k in "${!val[@]}"; do [ -n "${put[$k]+x}" ] || printf '%s=%q\n' "$k" "${val[$k]}"; done >> "$tmp"
cmp -s -- "$tmp" "$f" && exit 0
mkdir -p "$st/hoangducdt/cfg-backups"
cp -p -- "$f" "$(mktemp "$st/hoangducdt/cfg-backups/options.env.$(date +%Y%m%d-%H%M%S).XXXX")"
chmod 600 "$tmp"
mv -f -- "$tmp" "$f"
