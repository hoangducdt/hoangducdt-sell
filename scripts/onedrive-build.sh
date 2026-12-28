#!/usr/bin/env bash
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
self=$here/$(basename "${BASH_SOURCE[0]}")
src=$here/../onedrive
data=${XDG_DATA_HOME:-$HOME/.local/share}
config=${XDG_CONFIG_HOME:-$HOME/.config}
bindir=${SELL_ONEDRIVE_BINDIR:-$HOME/.local/bin}
bin=$bindir/sell-drive
old_bin=$bindir/sell-onedrive
ext=$data/nautilus-python/extensions/sell_drive.py
old_ext=$data/nautilus-python/extensions/sell_onedrive.py
emblems=$data/icons/hicolor/scalable/emblems
units=$config/systemd/user
accounts=(onedrive gdrive)
version=$data/hoangducdt/onedrive/VERSION
builderr=$data/hoangducdt/onedrive/build-error
gocache=${XDG_CACHE_HOME:-$HOME/.cache}/hoangducdt/go
go=${GO:-go}

mode=build
case ${1:-} in
    "") ;;
    --check) mode=check ;;
    --uninstall) mode=uninstall ;;
    *) echo "unknown argument: $1" >&2; exit 64 ;;
esac
if [ "$mode" != check ] && [ -n "${SELL_NESTED:-}" ]; then
    echo "not from the nested niri: it would replace the real session's daemon" >&2; exit 8
fi
failed() { mkdir -p "$(dirname "$builderr")" && printf '%s\n' "$1" > "$builderr"; echo "$1"; exit "$2"; }
if [ "$mode" != check ]; then
    mkdir -p -- "$data/hoangducdt/onedrive"
    exec 9> "$data/hoangducdt/onedrive/.build.lock"
    flock -w "${SELL_ONEDRIVE_LOCK_WAIT:-600}" 9 || failed "another build of Sell's OneDrive is running" 6
fi

want() {
    (cd "$src" && find . -type f \( -name '*.go' -o -name go.mod -o -name go.sum -o -path './integrations/*' \) \
        ! -path '*/__pycache__/*' ! -name '*.pyc' -print0 \
        | LC_ALL=C sort -z | xargs -0 sha256sum; sha256sum < "$self") | sha256sum | cut -d' ' -f1
}

if [ "$mode" = check ]; then
    have=0 want_n=$((1 + ${#accounts[@]}))
    { [ -x "$bin" ] || [ -x "$old_bin" ]; } && have=$((have + 1))
    for a in "${accounts[@]}"; do [ -f "$units/sell-$a.service" ] && have=$((have + 1)); done
    [ "$have" -gt 0 ] || { echo missing; exit 2; }
    if [ "$have" -lt "$want_n" ] || [ ! -x "$bin" ] || [ "$(cat "$version" 2>/dev/null)" != "$(want)" ]; then echo stale; exit 1; fi
    echo ok; exit 0
fi

if [ "$mode" = uninstall ]; then
    for a in "${accounts[@]}"; do
        systemctl --user disable --now "sell-$a.service" >/dev/null 2>&1 || true
        b=$bin
        [ -x "$b" ] || b=$old_bin
        if [ -x "$b" ] && ! "$b" --account "$a" unbackup >/dev/null 2>&1 \
            && ! { [ "$a" = onedrive ] && "$b" unbackup >/dev/null 2>&1; }; then
            echo "onedrive-build: $a: các thư mục đã sao lưu chưa trỏ lại chỗ cũ (sell-drive unbackup lỗi)" >&2
        fi
        rm -f "$units/sell-$a.service"
    done
    rm -f "$bin" "$old_bin" "$ext" "$old_ext" "$version" "$builderr" "$emblems"/sell-drive-*.svg "$emblems"/sell-onedrive-*.svg
    chmod -R u+w "$gocache" 2>/dev/null || true
    rm -rf "$gocache"
    systemctl --user daemon-reload >/dev/null 2>&1 || true
    exit 0
fi

case $bin in *[[:space:]\"\\%]*) failed "unsupported path: $bin" 65 ;; esac
if ! command -v "$go" >/dev/null 2>&1; then failed "missing go" 4; fi
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$bindir"
proxy=$(cd "$src" && "$go" env GOPROXY 2>/dev/null || true)
ok=1
IFS=',|' read -r -a parts <<< "$proxy"
for p in "${parts[@]}"; do [[ "$p" =~ ^(https://[A-Za-z0-9._~:/@%+-]+|direct|off)$ ]] || ok=0; done
{ [ "$ok" = 1 ] && [ "${#parts[@]}" -gt 0 ] && [[ "$proxy" != *$'\n'* ]]; } || proxy=""
if ! (cd "$src" && env GOENV=off GOFLAGS= GOPROXY="$proxy" GOTOOLCHAIN=local GOSUMDB=sum.golang.org GOPRIVATE= GOINSECURE= GONOSUMDB= \
        GOMODCACHE="$gocache/mod" GOCACHE="$gocache/build" GOPATH="$gocache/path" \
        CGO_ENABLED=0 "$go" build -modcacherw -trimpath -o "$tmp/sell-drive" ./cmd/sell-drive) 2>"$tmp/err"; then
    failed "build failed: $(tail -n 5 "$tmp/err" | tr '\n' ' ')" 5
fi
rm -f "$builderr"
install -m 0755 "$tmp/sell-drive" "$bindir/.sell-drive.new"
mv -f "$bindir/.sell-drive.new" "$bin"
ln -sfn sell-drive "$bindir/.sell-onedrive.new"
mv -fT "$bindir/.sell-onedrive.new" "$old_bin"

install -Dm 0644 "$src/integrations/nautilus/sell_drive.py" "$ext"
rm -f "$old_ext" "$emblems"/sell-onedrive-*.svg
mkdir -p "$emblems"
for f in "$src"/integrations/emblems/sell-drive-*.svg; do install -m 0644 "$f" "$emblems/"; done
command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -q "$data/icons/hicolor" 2>/dev/null || true

mkdir -p "$units"
for a in "${accounts[@]}"; do
    name=OneDrive
    [ "$a" = gdrive ] && name="Google Drive"
    cat > "$tmp/unit" <<EOF
# Hoàng Đức Sell — $name (scripts/onedrive-build.sh)
[Unit]
Description=$name (Hoàng Đức Sell)
StartLimitIntervalSec=300
StartLimitBurst=5

[Service]
Type=notify
TimeoutStartSec=60
ExecStart=$bin --account $a mount
ExecStopPost=-$bin --account $a unmount-stale
TimeoutStopFailureMode=abort
Environment=GOTRACEBACK=all
Restart=on-failure
RestartSec=10
RestartPreventExitStatus=2

[Install]
WantedBy=default.target
EOF
    install -m 0644 "$tmp/unit" "$units/sell-$a.service"
done
reloaded=1
systemctl --user daemon-reload >/dev/null 2>&1 || reloaded=0
left=""
for a in "${accounts[@]}"; do
    if systemctl --user is-active -q "sell-$a.service" 2>/dev/null; then
        if [ "$reloaded" = 0 ] || ! systemctl --user try-restart "sell-$a.service"; then left="$left sell-$a.service"; fi
    fi
done
if [ -n "$left" ]; then
    echo "built, but not restarted on it:$left (systemctl --user restart …)" >&2
    exit 7
fi
mkdir -p "$(dirname "$version")"
want > "$version"
echo ok
