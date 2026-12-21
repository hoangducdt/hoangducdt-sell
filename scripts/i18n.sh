# shellcheck shell=bash
__sell_lang() {
    local l="${DOT_LANG:-}" c="${XDG_CONFIG_HOME:-$HOME/.config}/hoangducdt/config.json"
    if [ -z "$l" ] && [ -f "$c" ]; then
        if command -v jq >/dev/null; then l="$(jq -r '.appearance.language // empty' "$c" 2>/dev/null)"
        else l="$(tr -d '\n' < "$c" | grep -o '"appearance"[^}]*"language"[[:space:]]*:[[:space:]]*"[a-z]*"' | grep -o '"[a-z]*"$' | tr -d '"')"; fi
    fi
    case "${l:-${LC_ALL:-${LC_MESSAGES:-${LANG:-}}}}" in en*) echo en ;; zh*) echo zh ;; *) echo vi ;; esac
}
SELL_TLANG="$(__sell_lang)"; [ "$SELL_TLANG" = zh ] && [ "${TERM:-}" = linux ] && SELL_TLANG=en
declare -gA __T=()
__tsv="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/install-i18n.tsv"
if [ "$SELL_TLANG" != vi ] && [ -f "$__tsv" ]; then
    while IFS=$'\t' read -r __vi __en __zh; do
        case "$__vi" in ''|'#'*) continue ;; esac
        if [ "$SELL_TLANG" = en ]; then __T["$__vi"]="$__en"; else __T["$__vi"]="$__zh"; fi
    done < "$__tsv"
fi
t() {
    local s="${__T[$1]:-$1}" out="" n
    shift
    while [[ $s =~ ^(([^%]|%[^1-9])*)%([1-9])(.*)$ ]]; do
        n=${BASH_REMATCH[3]}; out+="${BASH_REMATCH[1]}"
        if [ "$n" -le $# ]; then out+="${!n}"; else out+="%$n"; fi
        s="${BASH_REMATCH[4]}"
    done
    printf '%s' "$out$s"
}
