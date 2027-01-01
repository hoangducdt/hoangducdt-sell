#!/usr/bin/env bash
set -euo pipefail
usage() { echo "login-build.sh --want   what the version built from this folder would hold, as one checksum
login-build.sh <folder ending in /login-stage>   builds Sell's login manager there, as you; scripts/login-ctl.sh install puts it in place" >&2; exit 2; }

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
repo=$(cd "$here/.." && pwd)
# shellcheck source=scripts/go-build.sh
. "$here/go-build.sh"
shell_parts=(app-greeter.qml assets components config lib modules services theme)
want() {
    (cd -- "$repo" && find "${shell_parts[@]}" login scripts/login-build.sh scripts/go-build.sh -type f ! -name '*_test.go' -print0 | LC_ALL=C sort -z | xargs -0 sha256sum) | sha256sum | cut -d' ' -f1
}
out=${1:-}
if [ "$out" = --want ]; then want; exit 0; fi
[ "$(basename -- "${out:-x}")" = login-stage ] || usage
fail() { echo "$1"; exit "$2"; }
for c in go gcc jq; do command -v "$c" >/dev/null || fail "missing $c" 4; done
rm -rf -- "$out"
mkdir -p -- "$out"
err=$(mktemp)
trap 'rm -f "$err"' EXIT
gcc -std=gnu17 -O2 -Wall -Wextra -Werror -D_FORTIFY_SOURCE=3 -fstack-protector-strong -fstack-clash-protection -fcf-protection -fPIE -pie \
    -Wl,-z,relro,-z,now "$repo/login/pam/sell-login-pam.c" -o "$out/sell-login-pam" -lpam -lsystemd 2>"$err" || fail "build failed: $(tail -n 5 "$err" | tr '\n' ' ')" 5
cache=${XDG_CACHE_HOME:-$HOME/.cache}/hoangducdt/go
for p in sell-login sell-login-rescue; do
    go_build_safe "$repo/login" "$cache" "$(realpath -- "$out")/$p" "./cmd/$p" "$err" || fail "build failed: $(tail -n 5 "$err" | tr '\n' ' ')" 5
done
cp -R -- "$repo"/login/system "$repo"/login/{VERSION,OLDEST} "$repo"/login/sessions/{sell-safe,safe.kdl} "$repo/login/greeter/sell-greeter" "$out/"
mkdir -p -- "$out/sessions" "$out/greeter"
cp -- "$repo/login/sessions/sell-safe.desktop" "$out/sessions/"
cp -R -- "${shell_parts[@]/#/$repo/}" "$repo/login/greeter/greeter.kdl" "$out/greeter/"
want > "$out/CONTENT"
echo ok
