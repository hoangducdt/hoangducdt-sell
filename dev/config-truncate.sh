#!/usr/bin/env bash
# config.json rewritten in place by another program (an editor, `jq … > tmp; cat tmp > config.json`):
# the file is empty for a moment. The shell must keep its config and not save the empty read
# (2026-12-09: an empty read became {} and desktop widgets seeding defaults wrote it — config gone).
#   dev/config-truncate.sh [config.json] [seconds empty] [rounds]   (default: nested niri's config, 1 s, 3)
# The shell's bad write came ~300 ms AFTER the empty read (its write timer), i.e. after the rewrite had
# finished. Reproduced on the old code with a 1 s gap (0–0.4 s: the watcher read the file whole).
# Backs the file up first; restores it when a round fails. Exit 0 = the file came back whole every round.
set -euo pipefail
cd "$(dirname "$0")/.."
C="${1:-}"
if [ -z "$C" ]; then eval "$(scripts/dev-nested.sh --env)"; C="$SELL_NESTED/config/hoangducdt/config.json"; fi
gap="${2:-1}" rounds="${3:-3}"
[ -s "$C" ] || { echo "không có $C" >&2; exit 2; }
bak="$(mktemp "${TMPDIR:-/tmp}/config-truncate.XXXXXX")"
cp -- "$C" "$bak"
for r in $(seq "$rounds"); do
    : > "$C"                       # truncated, as a rewrite in place starts
    sleep "$gap"
    cat -- "$bak" > "$C"           # the new content (here: the same) written into the same inode
    sleep 2                        # the shell's read-back + any write it would make
    if ! cmp -s -- "$C" "$bak"; then
        echo "LỖI vòng $r: shell đã ghi đè config.json ($(wc -c < "$C") byte, trước đó $(wc -c < "$bak")) — khôi phục từ $bak"
        cp -- "$bak" "$C.restore.$$" && mv -f -- "$C.restore.$$" "$C"
        exit 1
    fi
done
echo "OK: config.json còn nguyên sau $rounds vòng"; rm -f -- "$bak"
