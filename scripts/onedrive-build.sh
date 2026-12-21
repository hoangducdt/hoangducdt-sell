#!/usr/bin/env bash
# Build and install Sell's cloud drives (OneDrive, Google Drive) for this user — no root
# (docs/6.159.9-onedrive-packaging.md):
#   ~/.local/bin/sell-onedrive                                  the daemon (onedrive/, Go), one process for each
#                                                               account
#   ~/.local/share/nautilus-python/extensions/sell_onedrive.py   right-click menu + emblems in Nautilus
#   ~/.local/share/icons/hicolor/scalable/emblems/sell-onedrive-*.svg
#   ~/.config/systemd/user/sell-onedrive.service                mounts the drive in the folder chosen in
#                                                               Settings (~/OneDrive by default; enabled
#                                                               by Settings / install.sh, never here)
#   ~/.config/systemd/user/sell-gdrive.service                  the same for Google Drive (~/GoogleDrive)
# A service already running is restarted on the new binary.
#   onedrive-build.sh [--check] [--uninstall]
#   --check: print ok | stale | missing (exit 0 | 1 | 2), build nothing
#   --uninstall: stop + disable the services, remove the files above; the sign-in, the database and the
#                contents (~/.local/state/hoangducdt/{onedrive,gdrive}) stay
# Exit 4 + "missing go" without Go, 5 + "build failed: <the compiler's last lines>".
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
self=$here/$(basename "${BASH_SOURCE[0]}")
src=$here/../onedrive
data=${XDG_DATA_HOME:-$HOME/.local/share}
config=${XDG_CONFIG_HOME:-$HOME/.config}
bindir=${SELL_ONEDRIVE_BINDIR:-$HOME/.local/bin}
bin=$bindir/sell-onedrive
ext=$data/nautilus-python/extensions/sell_onedrive.py
emblems=$data/icons/hicolor/scalable/emblems
units=$config/systemd/user
accounts=(onedrive gdrive)
version=$data/hoangducdt/onedrive/VERSION
# why the last build failed (Settings: "not installed yet — Reinstall"; gone once built — audit 6.159.10 R3-5)
builderr=$data/hoangducdt/onedrive/build-error
# go's caches, the install's own: writable (-modcacherw), removed with it — not ~/go, read-only (R3-5)
gocache=${XDG_CACHE_HOME:-$HOME/.cache}/hoangducdt/go
go=${GO:-go}

mode=build
case ${1:-} in
    "") ;;
    --check) mode=check ;;
    --uninstall) mode=uninstall ;;
    *) echo "unknown argument: $1" >&2; exit 64 ;;
esac
# the nested niri (scripts/dev-nested.sh) shares ~/.local/bin and the user manager with the real session:
# no build or uninstall from there (audit 6.160.8 N7)
if [ "$mode" != check ] && [ -n "${SELL_NESTED:-}" ]; then
    echo "not from the nested niri: it would replace the real session's daemon" >&2; exit 8
fi
# one build / uninstall at a time: Settings' "Update" and install.sh --update over the same files (audit 11
# R1#9) — the second waits; exit 6 after the wait. SELL_ONEDRIVE_LOCK_WAIT: tests only
if [ "$mode" != check ]; then
    mkdir -p -- "$data/hoangducdt/onedrive"
    exec 9> "$data/hoangducdt/onedrive/.build.lock"
    flock -w "${SELL_ONEDRIVE_LOCK_WAIT:-600}" 9 || { echo "another build of Sell's OneDrive is running" >&2; exit 6; }
fi

# what the install is made of: the Go sources, the integrations and this script (it writes the unit) —
# not Python's byte-code, which an import of the extension (its test) leaves beside it
want() {
    (cd "$src" && find . -type f \( -name '*.go' -o -name go.mod -o -name go.sum -o -path './integrations/*' \) \
        ! -path '*/__pycache__/*' ! -name '*.pyc' -print0 \
        | LC_ALL=C sort -z | xargs -0 sha256sum; sha256sum < "$self") | sha256sum | cut -d' ' -f1
}

if [ "$mode" = check ]; then
    [ -x "$bin" ] || { echo missing; exit 2; }
    for a in "${accounts[@]}"; do   # (each drive's unit: a Google-only install has none other — audit 6.160.8 R1-12)
        [ -f "$units/sell-$a.service" ] || { echo missing; exit 2; }
    done
    if [ "$(cat "$version" 2>/dev/null)" != "$(want)" ]; then echo stale; exit 1; fi
    echo ok; exit 0
fi

if [ "$mode" = uninstall ]; then
    for a in "${accounts[@]}"; do
        systemctl --user disable --now "sell-$a.service" >/dev/null 2>&1 || true
        # folders backed up into the drive point back at their old ones (else they point into a folder that
        # is no longer the drive — audit 6.159.10 R3-3); the files stay in the cloud
        # (a binary of before accounts takes `unbackup` alone — audit 6.160.8 R3-M3; not given back: said)
        if [ -x "$bin" ] && ! "$bin" --account "$a" unbackup >/dev/null 2>&1 \
            && ! { [ "$a" = onedrive ] && "$bin" unbackup >/dev/null 2>&1; }; then
            echo "onedrive-build: $a: các thư mục đã sao lưu chưa trỏ lại chỗ cũ (sell-onedrive unbackup lỗi)" >&2
        fi
        rm -f "$units/sell-$a.service"
    done
    rm -f "$bin" "$ext" "$version" "$builderr" "$emblems"/sell-onedrive-*.svg
    chmod -R u+w "$gocache" 2>/dev/null || true # (a module cache from before -modcacherw)
    rm -rf "$gocache"
    systemctl --user daemon-reload >/dev/null 2>&1 || true
    exit 0
fi

# the unit names the binary by its path: refuse one systemd would read differently — before anything is
# installed (audit 6.159.10 F-24)
case $bin in *[[:space:]\"\\%]*) echo "unsupported path: $bin" >&2; exit 65 ;; esac
failed() { mkdir -p "$(dirname "$builderr")" && printf '%s\n' "$1" > "$builderr"; echo "$1"; exit "$2"; }
if ! command -v "$go" >/dev/null 2>&1; then failed "missing go" 4; fi
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$bindir"
# the user's go env (~/.config/go/env: GOFLAGS=-toolexec=…) and the settings that run code or skip the
# checksum database are not taken: the build runs in the install's terminal (audit 6.159.10 F-R2-01)
# but the module proxy the user set (go env -w GOPROXY=…: proxy.golang.org is out of reach behind some
# firewalls — audit 11 R3#7), only as a list of https URLs / direct / off; anything else: Go's default
proxy=$(cd "$src" && "$go" env GOPROXY 2>/dev/null || true)
ok=1
IFS=',|' read -r -a parts <<< "$proxy"
for p in "${parts[@]}"; do [[ "$p" =~ ^(https://[A-Za-z0-9._~:/@%+-]+|direct|off)$ ]] || ok=0; done
{ [ "$ok" = 1 ] && [ "${#parts[@]}" -gt 0 ] && [[ "$proxy" != *$'\n'* ]]; } || proxy=""
if ! (cd "$src" && env GOENV=off GOFLAGS= GOPROXY="$proxy" GOTOOLCHAIN=local GOSUMDB=sum.golang.org GOPRIVATE= GOINSECURE= GONOSUMDB= \
        GOMODCACHE="$gocache/mod" GOCACHE="$gocache/build" GOPATH="$gocache/path" \
        CGO_ENABLED=0 "$go" build -modcacherw -trimpath -o "$tmp/sell-onedrive" ./cmd/sell-onedrive) 2>"$tmp/err"; then
    failed "build failed: $(tail -n 5 "$tmp/err" | tr '\n' ' ')" 5
fi
rm -f "$builderr"
install -m 0755 "$tmp/sell-onedrive" "$bindir/.sell-onedrive.new"
mv -f "$bindir/.sell-onedrive.new" "$bin"

install -Dm 0644 "$src/integrations/nautilus/sell_onedrive.py" "$ext"
mkdir -p "$emblems"
for f in "$src"/integrations/emblems/sell-onedrive-*.svg; do install -m 0644 "$f" "$emblems/"; done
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
# (its mount taken off once it stops, if it died with it — one at a folder changed since: audit 6.160.8 N8)
ExecStopPost=-$bin --account $a unmount-stale
# not ended within the stop timeout: aborted, not killed — Go writes every goroutine's stack to the journal
TimeoutStopFailureMode=abort
Environment=GOTRACEBACK=all
Restart=on-failure
RestartSec=10
# exit 2: the folder holds files / cannot be mounted — a restart does not fix it (Settings says why)
RestartPreventExitStatus=2

[Install]
WantedBy=default.target
EOF
    install -m 0644 "$tmp/unit" "$units/sell-$a.service"
done
# a running daemon moved onto the new binary before the build counts as done: one left running on the old
# one (daemon-reload / try-restart failing) is said, exit 7, and VERSION not written — --check says stale,
# Settings offers the update again (audit 6.160.8 N5). None running (no user manager: a chroot): fine.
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
