#!/usr/bin/env bash
set -uo pipefail
repo="${1:-$(cd "$(dirname "$0")/.." && pwd)}"
SYSROOT="${SYSROOT:-}"
mapfile -t entries < <(sed -nE 's/^ *(HELPERS=\()?"([^"]+:\$SYSROOT[^"]+:[0-7]+)"\)?$/\2/p' "$repo/scripts/install.sh")
[ "${#entries[@]}" -gt 0 ] || { echo "FAIL no HELPERS list in $repo/scripts/install.sh"; exit 2; }
bad=0
for e in "${entries[@]}"; do
    src="${e%%:*}" rest="${e#*:}"
    dst="${rest%:*}" mode="${rest##*:}"
    dst="${dst/\$SYSROOT/$SYSROOT}"
    if [ ! -f "$dst" ]; then echo "MISSING $dst"; bad=$((bad + 1)); continue; fi
    if ! cmp -s "$repo/$src" "$dst"; then echo "OLD     $dst (differs from $src)"; bad=$((bad + 1)); continue; fi
    got=$(stat -c '%a %u %g' "$dst")
    if [ "$got" != "$mode 0 0" ]; then echo "MODE    $dst: $got, want $mode 0 0"; bad=$((bad + 1)); continue; fi
    echo "OK      $dst"
done
echo "helpers + polkit: ${#entries[@]} checked, $bad not current"
[ "$bad" = 0 ]
