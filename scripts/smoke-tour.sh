#!/usr/bin/env bash
set -uo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"

if [ "${1:-}" = --inside ]; then
    out="$SMOKE_T/result"; : > "$out"
    fail() { echo "FAIL $*" >> "$out"; }
    ipc() { timeout 10 qs ipc -p "$repo/shell.qml" call "$@" 2>&1; }
    step() { echo "== tour: $*" >> "$SMOKE_T/log"; echo "$*" >> "$SMOKE_T/steps"; }
    settle() { sleep "${SMOKE_PAUSE:-0.6}"; [ -z "${SMOKE_SHOTS:-}" ] || grim "$SMOKE_SHOTS/$(wc -l < "$SMOKE_T/steps")-$(tail -n1 "$SMOKE_T/steps" | tr -c "[:alnum:]\n" _).png" 2>/dev/null; }
    panel_is() { [[ "$(ipc shell state)" == *"\"openPanel\":\"$1\""* ]] || fail "$2: not open ($(ipc shell state | head -c 200))"; }
    step start
    env --default-signal=INT,QUIT qs -n -p "$repo/shell.qml" >> "$SMOKE_T/log" 2>&1 & pid=$!
    for _ in $(seq 60); do grep -q 'Configuration Loaded\|Failed to load' "$SMOKE_T/log" && break; sleep 0.5; done
    if grep -q 'Configuration Loaded' "$SMOKE_T/log"; then
        sleep 4
        step windows
        for n in 1 2 3 4; do
            printf 'import QtQuick\nWindow { visible: true; width: 700; height: 400; title: "w%s" }\n' "$n" > "$SMOKE_T/w$n.qml"
            "${QML:-/usr/lib/qt6/bin/qml}" "$SMOKE_T/w$n.qml" >/dev/null 2>&1 &
        done
        for _ in $(seq 40); do [ "$(niri msg --json windows | grep -o '"title":"w[0-9]"' | wc -l)" = 4 ] && break; sleep 0.25; done
        [ "$(niri msg --json windows | grep -o '"title":"w[0-9]"' | wc -l)" = 4 ] || fail "windows: the test windows did not open"
        settle
        for a in focus-column-first focus-column-last toggle-overview toggle-overview; do niri msg action "$a"; settle; done
        step notification; notify-send -a smoke "Smoke" "Code 123456"; settle
        for p in dashboard quickactions ai cheatsheet session wallpaper; do
            step "panel $p"; ipc shell toggle "$p" >/dev/null; settle; panel_is "$p" "panel $p"; ipc shell toggle "$p" >/dev/null
        done
        for p in main notifs hotspot recordings; do
            step "syspanel $p"; ipc shell syspanel "$p" >/dev/null; settle; panel_is syspanel "syspanel $p"; ipc shell syspanel "$p" >/dev/null
        done
        for p in wifi bluetooth; do
            step "syspanel $p opens network"; ipc shell syspanel "$p" >/dev/null; settle; panel_is network "syspanel $p"; ipc shell network "$p" >/dev/null
        done
        for p in wifi bluetooth audio; do
            step "network $p"; ipc shell network "$p" >/dev/null; settle; panel_is network "network $p"; ipc shell network "$p" >/dev/null
        done
        for p in "" ">" "=1+2" "#" "~" ";" ":" "*" "@a" "?a" "!en a"; do
            step "launcher '$p'"; ipc launcher open "$p" >/dev/null; settle; panel_is launcher "launcher '$p'"; ipc launcher toggle >/dev/null
        done
        ipc config set launcher.grid true >/dev/null
        for p in "" ":" ":flag viet"; do
            step "launcher grid '$p'"; ipc launcher open "$p" >/dev/null; settle; panel_is launcher "launcher grid '$p'"; ipc launcher toggle >/dev/null
        done
        ipc config set launcher.grid false >/dev/null
        step "quick tools: power timer"; ipc powertimer open >/dev/null; settle; panel_is quickactions "power timer"; ipc shell toggle quickactions >/dev/null
        for a in next next prev; do step "switcher $a"; ipc switcher "$a" >/dev/null; settle; done
        while IFS= read -r p; do
            step "settings $p"; ipc shell settingsPage "$p" >/dev/null; settle; settle
            [[ "$(ipc shell state)" == *'"settingsOpen":true'* ]] || fail "settings $p: not open"
        done < <(sed -nE 's/^ *\{ label: "([^"]+)", icon: "[^"]+", comp: \w+ \}.*/\1/p' "$repo/modules/settings/SettingsWindow.qml")
        step "settings search"; ipc shell settingsSearch "font" >/dev/null; settle; ipc shell settings >/dev/null
        step recording; ipc record toggle >/dev/null; settle; settle
        [[ "$(ipc record status)" == *'"recording":true'* ]] || fail "recording: not started"
        step "recording paused"; ipc record pause >/dev/null; settle
        [[ "$(ipc record status)" == *'"paused":true'* ]] || fail "recording: not paused"
        step "recording, vertical bar"; r="$(ipc config set bar.position '"left"')"; [ "$r" = ok ] || fail "vertical bar: $r"; settle; settle; ipc config set bar.position '"top"' >/dev/null
        ipc record discard >/dev/null; sleep 1
        [[ "$(ipc record status)" == *'"recording":false'* ]] || fail "recording: not discarded"
        step magnifier; ipc magnifier toggle >/dev/null; settle; settle
        [[ "$(ipc magnifier state)" == *'"shown":true'* ]] || fail "magnifier: not shown ($(ipc magnifier state | head -c 200))"
        ipc magnifier toggle >/dev/null
        step "game hud"; ipc gamehud on >/dev/null; settle; ipc gamehud off >/dev/null
        for f in dashboard quickactions; do
            step "feature $f off / on"; ipc config set "features.$f" false >/dev/null; settle; ipc config set "features.$f" true >/dev/null; settle
            ipc shell toggle "$f" >/dev/null; settle; ipc shell toggle "$f" >/dev/null
        done
        step "widget editor"; ipc widgets edit >/dev/null; settle; ipc widgets select clock >/dev/null; settle; ipc widgets edit >/dev/null
        IFS=',' read -ra styles <<< "$(ipc theme styles)"
        [ "${#styles[@]}" -gt 1 ] || fail "theme styles: ${styles[*]}"
        for m in light dark; do
            ipc theme setMode "$m" >/dev/null
            for s in "${styles[@]}"; do
                s="${s# }"; step "style $s ($m)"; [ "$(ipc theme setStyle "$s")" = ok ] || fail "style $s"
                ipc shell toggle dashboard >/dev/null; settle; ipc shell toggle dashboard >/dev/null
            done
        done
        for l in en zh vi; do step "language $l"; [ "$(ipc config set appearance.language "\"$l\"")" = ok ] || fail "language $l"; settle; done
        step "app: pictures"
        "$repo/scripts/app.sh" view "$repo/site/icon.svg" "$repo/assets/logos/niri.svg" >> "$SMOKE_T/log" 2>&1 & app=$!
        for _ in $(seq 40); do [[ "$(niri msg --json windows)" == *'"app_id":"dev.hoangducdt.sell.view"'* ]] && break; sleep 0.25; done
        [[ "$(niri msg --json windows)" == *'"app_id":"dev.hoangducdt.sell.view"'* ]] || fail "app pictures: no window"
        settle; kill "$app" 2>/dev/null; settle
        step "app: files"
        "$repo/scripts/app.sh" files "$repo" >> "$SMOKE_T/log" 2>&1 & app=$!
        for _ in $(seq 40); do [[ "$(niri msg --json windows)" == *'"app_id":"dev.hoangducdt.sell.files"'* ]] && break; sleep 0.25; done
        [[ "$(niri msg --json windows)" == *'"app_id":"dev.hoangducdt.sell.files"'* ]] || fail "app files: no window"
        settle; kill "$app" 2>/dev/null; settle
        step "app: text editor"
        "$repo/scripts/app.sh" edit "$repo/README.md" >> "$SMOKE_T/log" 2>&1 & app=$!
        for _ in $(seq 40); do [[ "$(niri msg --json windows)" == *'"app_id":"dev.hoangducdt.sell.edit"'* ]] && break; sleep 0.25; done
        [[ "$(niri msg --json windows)" == *'"app_id":"dev.hoangducdt.sell.edit"'* ]] || fail "app text editor: no window"
        settle; kill "$app" 2>/dev/null; settle
        step "app: player"
        "$repo/scripts/app.sh" play "$repo/assets/sounds/bubble/connect.wav" >> "$SMOKE_T/log" 2>&1 & app=$!
        for _ in $(seq 40); do [[ "$(niri msg --json windows)" == *'"app_id":"dev.hoangducdt.sell.play"'* ]] && break; sleep 0.25; done
        [[ "$(niri msg --json windows)" == *'"app_id":"dev.hoangducdt.sell.play"'* ]] || fail "app player: no window"
        settle; kill "$app" 2>/dev/null; settle
        step "app: pdf"
        printf '%%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]>>endobj\ntrailer<</Root 1 0 R>>\n%%%%EOF\n' > "$SMOKE_T/a.pdf"
        "$repo/scripts/app.sh" pdf "$SMOKE_T/a.pdf" >> "$SMOKE_T/log" 2>&1 & app=$!
        for _ in $(seq 40); do [[ "$(niri msg --json windows)" == *'"app_id":"dev.hoangducdt.sell.pdf"'* ]] && break; sleep 0.25; done
        [[ "$(niri msg --json windows)" == *'"app_id":"dev.hoangducdt.sell.pdf"'* ]] || fail "app pdf: no window"
        settle; kill "$app" 2>/dev/null; settle
        step "app: share"
        SELL_SHARE='{"mode":"cast","app":"kitty","sources":[{"key":"w1","kind":2,"app":"kitty","title":"a"}]}' "$repo/scripts/app.sh" share >> "$SMOKE_T/log" 2>&1 & app=$!
        for _ in $(seq 40); do [[ "$(niri msg --json windows)" == *'"app_id":"dev.hoangducdt.sell.share"'* ]] && break; sleep 0.25; done
        [[ "$(niri msg --json windows)" == *'"app_id":"dev.hoangducdt.sell.share"'* ]] || fail "app share: no window"
        settle; kill "$app" 2>/dev/null; settle
        step "app: downloads"
        "$repo/scripts/app.sh" get >> "$SMOKE_T/log" 2>&1 & app=$!
        for _ in $(seq 40); do [[ "$(niri msg --json windows)" == *'"app_id":"dev.hoangducdt.sell.get"'* ]] && break; sleep 0.25; done
        [[ "$(niri msg --json windows)" == *'"app_id":"dev.hoangducdt.sell.get"'* ]] || fail "app downloads: no window"
        settle; kill "$app" 2>/dev/null; settle
        step "app: disks"
        "$repo/scripts/app.sh" disks >> "$SMOKE_T/log" 2>&1 & app=$!
        for _ in $(seq 40); do [[ "$(niri msg --json windows)" == *'"app_id":"dev.hoangducdt.sell.disks"'* ]] && break; sleep 0.25; done
        [[ "$(niri msg --json windows)" == *'"app_id":"dev.hoangducdt.sell.disks"'* ]] || fail "app disks: no window"
        settle; kill "$app" 2>/dev/null; settle
        step "lock preview"; ipc lock preview >/dev/null; settle; settle; ipc lock preview >/dev/null
        step lock; ipc lock lock >/dev/null; settle; settle
        step end
        kill -0 "$pid" 2>/dev/null || fail "the shell died"
        [[ "$(ipc shell state)" == *openPanel* ]] || fail "the shell does not answer any more"
    else fail "configuration not loaded"; fi
    echo finished >> "$out"
    kill "$pid" 2>/dev/null
    exit 0
fi

for c in qs niri cage dbus-run-session notify-send; do command -v "$c" >/dev/null || { echo "smoke-tour: missing $c" >&2; exit 2; }; done
cleanup() {
    fusermount3 -uz "$t/run/gvfs" 2>/dev/null || fusermount -uz "$t/run/gvfs" 2>/dev/null
    rm -rf "$t" 2>/dev/null || { sleep 1; rm -rf "$t"; }
}
t="$(mktemp -d)"; trap cleanup EXIT
mkdir -p "$t"/{bin,cfg,data,state,cache,run}; chmod 700 "$t/run"
mkdir -p "$t/data/dbus-1/services"; printf '[D-BUS Service]\nName=org.kde.kdeconnect\nExec=/bin/false\n' > "$t/data/dbus-1/services/org.kde.kdeconnect.service"
for c in systemctl loginctl systemd-inhibit pkexec sudo ddcutil brightnessctl; do printf '#!/bin/sh\nexit 1\n' > "$t/bin/$c"; chmod +x "$t/bin/$c"; done
printf '#!/bin/bash\n[ "$1" = --list-capture-options ] && { echo screen; echo "DP-1|1920x1080"; exit 0; }\ntrap "exit 0" INT TERM\ntrap : USR2\nwhile :; do sleep 0.2; done\n' > "$t/bin/gpu-screen-recorder"; chmod +x "$t/bin/gpu-screen-recorder"
[ -z "${SMOKE_SHOTS:-}" ] || { mkdir -p "$SMOKE_SHOTS"; SMOKE_SHOTS="$(cd "$SMOKE_SHOTS" && pwd)"; }
printf 'prefer-no-csd\nhotkey-overlay { skip-at-startup; }\nspawn-at-startup "%s" "--inside"\n' "$repo/scripts/smoke-tour.sh" > "$t/niri.kdl"
env -i PATH="$t/bin:$PATH" HOME="$t" USER="${USER:-smoke}" LANG=C.UTF-8 SMOKE_T="$t" SMOKE_SHOTS="${SMOKE_SHOTS:-}" SMOKE_PAUSE="${SMOKE_PAUSE:-0.6}" \
    XDG_CONFIG_HOME="$t/cfg" XDG_DATA_HOME="$t/data" XDG_STATE_HOME="$t/state" XDG_CACHE_HOME="$t/cache" \
    SELL_TRASH_DIR="$t/data/Trash" XDG_RUNTIME_DIR="$t/run" DBUS_SYSTEM_BUS_ADDRESS="unix:path=$t/no-system-bus" LIBGL_ALWAYS_SOFTWARE=1 \
    WLR_BACKENDS=headless WLR_RENDERER=pixman WLR_LIBINPUT_NO_DEVICES=1 \
    timeout "${SMOKE_TIMEOUT:-420}" dbus-run-session -- cage -- niri -c "$t/niri.kdl" > "$t/compositor.log" 2>&1 & run=$!
while kill -0 "$run" 2>/dev/null && ! grep -qx finished "$t/result" 2>/dev/null; do sleep 0.5; done
kill "$run" 2>/dev/null; wait "$run" 2>/dev/null
[ -z "${SMOKE_LOG:-}" ] || sed 's/\x1b\[[0-9;]*m//g' "$t/log" > "$SMOKE_LOG" 2>/dev/null
bad="$(sed 's/\x1b\[[0-9;]*m//g' "$t/log" 2>/dev/null | awk '
    /^== tour: / { step = substr($0, 10); next }
    /Failed to load configuration|is not a type|unavailable|TypeError|ReferenceError|SyntaxError|RangeError|Cannot assign|Unable to assign|Non-existent attached object|is not defined|is not a function|Cannot read property|Cannot call method|Binding loop|set multiple times|Required property|Ignoring sourceSize request|not texture provider|Grid contains more visible items|ServerNotFoundError/ {
        k = step "|" $0; if (!(k in seen)) { seen[k] = 1; print "[" step "] " $0 } }')"
fails="$(grep '^FAIL' "$t/result" 2>/dev/null)"
if ! grep -qx finished "$t/result" 2>/dev/null; then fails="$fails"$'\n'"FAIL the tour did not finish (last step: $(tail -n1 "$t/steps" 2>/dev/null))"$'\n'"$(tail -n 15 "$t/compositor.log")"; fi
if [ -n "$bad$fails" ]; then
    echo "smoke-tour: FAIL" >&2; [ -z "$bad" ] || echo "$bad" >&2; [ -z "$fails" ] || echo "$fails" >&2
    exit 1
fi
echo "smoke-tour: OK ($(wc -l < "$t/steps") steps)"
