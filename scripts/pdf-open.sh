#!/usr/bin/env bash
set -euo pipefail
file="${1:-}" out="${2:-}"
[[ "$file" = /* && "$out" = /*/sell-pdf-* ]] || { echo "pdf-open.sh /abs/file.pdf /abs/dir/sell-pdf-PID" >&2; exit 2; }
bad() { printf '{"ev":"bad","why":"%s"}\n' "$1"; exit "$2"; }
[ -f "$file" ] && [ -r "$file" ] || bad missing 3
command -v bwrap >/dev/null || bad tools 4
for old in "${out%/*}"/sell-pdf-*; do
    pid="${old##*-}"
    [ -d "$old" ] && [ -O "$old" ] && [[ "$pid" =~ ^[0-9]+$ ]] && [ ! -d "/proc/$pid" ] && rm -rf -- "$old"
done
here="$(cd "$(dirname "$0")" && pwd)"
mkdir -p -- "$out" && chmod 700 -- "$out"
[ -O "$out" ] && [ ! -L "$out" ] || bad tools 4
trap 'rm -rf -- "${out:?}"' EXIT
trap 'exit 143' TERM INT HUP
ulimit -v 6000000
bwrap --unshare-all --die-with-parent --new-session --cap-drop ALL \
    --ro-bind /usr /usr --symlink usr/lib /lib --symlink usr/lib /lib64 --symlink usr/bin /bin \
    --ro-bind-try /etc/fonts /etc/fonts --ro-bind-try /var/cache/fontconfig /var/cache/fontconfig \
    --proc /proc --dev /dev --tmpfs /tmp \
    --ro-bind "$here/pdf-worker.py" /worker.py --ro-bind "$file" /doc.pdf --bind "$out" /out \
    --clearenv --setenv PATH /usr/bin --setenv LC_ALL C.UTF-8 --setenv HOME /tmp --chdir /tmp -- \
    /usr/bin/python3 -I /worker.py /doc.pdf /out <&0 &
wait "$!"
