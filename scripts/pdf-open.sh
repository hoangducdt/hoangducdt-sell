#!/usr/bin/env bash
set -euo pipefail
file="${1:-}" out="${2:-}"
run="${XDG_RUNTIME_DIR:-${XDG_CACHE_HOME:-$HOME/.cache}/hoangducdt/run}"
[[ "$file" = /* && "${out%/*}" = "$run" && "${out##*/}" =~ ^sell-pdf-[0-9]+$ ]] || { echo "pdf-open.sh /abs/file.pdf \$XDG_RUNTIME_DIR/sell-pdf-PID" >&2; exit 2; }
bad() { printf '{"ev":"bad","why":"%s"}\n' "$1"; exit "$2"; }
clear_pages() {
    [ ! -L "$1" ] && [ -d "$1" ] && [ -O "$1" ] || return 0
    local f
    for f in "$1"/*.bmp "$1/print.pdf"; do
        if [[ "${f##*/}" =~ ^([0-9]+\.bmp|print\.pdf)$ ]]; then rm -f -- "$f"; fi
    done
    rmdir -- "$1" 2>/dev/null || true
}
[ -f "$file" ] && [ -r "$file" ] || bad missing 3
command -v bwrap >/dev/null || bad tools 4
for old in "$run"/sell-pdf-*; do
    pid="${old##*/sell-pdf-}"
    if [[ "$pid" =~ ^[0-9]+$ ]] && [ ! -d "/proc/$pid" ]; then clear_pages "$old"; fi
done
[ ! -L "$out" ] || bad tools 4
mkdir -p -- "$out"
[ ! -L "$out" ] && [ -O "$out" ] || bad tools 4
chmod 700 -- "$out"
trap 'clear_pages "$out"' EXIT
box=
trap '[ -z "$box" ] || { kill -KILL "$box" 2>/dev/null; wait "$box" 2>/dev/null; }; exit 143' TERM INT HUP
here="$(cd "$(dirname "$0")" && pwd)"
ulimit -v 6000000
bwrap --unshare-all --die-with-parent --new-session --cap-drop ALL \
    --ro-bind /usr /usr --symlink usr/lib /lib --symlink usr/lib /lib64 --symlink usr/bin /bin \
    --ro-bind-try /etc/fonts /etc/fonts --ro-bind-try /var/cache/fontconfig /var/cache/fontconfig \
    --proc /proc --dev /dev --tmpfs /tmp \
    --ro-bind "$here/pdf-worker.py" /worker.py --ro-bind "$file" /doc.pdf --bind "$out" /out \
    --clearenv --setenv PATH /usr/bin --setenv LC_ALL C.UTF-8 --setenv HOME /tmp --chdir /tmp -- \
    /usr/bin/python3 -I /worker.py /doc.pdf /out <&0 &
box=$!
wait "$box"
