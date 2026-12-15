// Clipboard history (services/Clipboard.qml) — the parts with no Qt in them (5.57).
//
// Secrets: a password manager offers its copy with the MIME type x-kde-passwordManagerHint=secret;
// wl-paste --watch (wl-clipboard 2.3+) then runs the command with CLIPBOARD_STATE=sensitive. The
// watcher skips those itself, whatever cliphist version is installed (older wl-clipboard marks
// nothing: everything is stored, as before).
// 6.4 private mode: the history watchers run only while not paused (clipboard.paused) — a copy
// made meanwhile is never stored (the watchers are stopped, not filtered)
function recording(available, paused) { return !!available && !paused; }

// 6.26: `skipFile` (optional): while it exists nothing is stored — the shell keeps it while an excluded
// app (excluded() below) has the focus
function watchCmd(type, skipFile) {
    return ["wl-paste", "--type", type, "--watch", "sh", "-c",
            '[ "${CLIPBOARD_STATE:-}" = sensitive ] && exit 0; [ -n "${1:-}" ] && [ -e "$1" ] && exit 0; exec cliphist store', "sh", skipFile || ""];
}

// Copy a secret (a code from a notification): marked sensitive so the watcher above skips it. A
// wl-copy before 2.3 has no --sensitive: the code is copied as before, then its own entry is taken
// out of the history once the watcher has stored it (exact text, never a line that only contains it)
// — before, it fell back to a plain copy and the code stayed in the history (audit 8 R2#L4).
function copySecretCmd(text) {
    // the text goes in the environment (only its owner reads /proc/<pid>/environ; argv any user can —
    // audit 9 R2-L3) and to wl-copy on stdin; awk compares strings ("" appended: as numbers "0123456"
    // was "123456" — audit 9 R2-L2)
    return { command: ["sh", "-c", 'printf %s "$SELL_SECRET" | wl-copy --sensitive 2>/dev/null && exit 0; printf %s "$SELL_SECRET" | wl-copy || exit 1; '
        + 'command -v cliphist >/dev/null 2>&1 || exit 0; i=0; '
        + 'while [ $i -lt 5 ]; do sleep 0.4; i=$((i+1)); '
        + 'l=$(cliphist list 2>/dev/null | awk -F "\\t" \'$2"" == ENVIRON["SELL_SECRET"]""\'); '
        + '[ -n "$l" ] && { printf "%s\\n" "$l" | cliphist delete; exit 0; }; done'],
        environment: { SELL_SECRET: String(text) } };
}

// Pins: texts the user keeps at the top of the list; kept by the shell (cliphist wipe / its size
// limit don't touch them) in ~/.local/state/hoangducdt/clip-pins.json, mode 0600.
const MAX_PINS = 50;
function parsePins(text) {
    let o;
    try { o = JSON.parse(String(text)); } catch (e) { return []; }
    if (!Array.isArray(o)) return [];
    return o.filter(p => p && typeof p.text === "string" && p.text !== "")
        .map(p => ({ text: p.text, at: typeof p.at === "number" ? p.at : 0 })).slice(0, MAX_PINS);
}
function serializePins(pins) { return JSON.stringify(pins) + "\n"; }
function isPinned(pins, text) { return (pins || []).some(p => p.text === text); }
function removePin(pins, text) { return (pins || []).filter(p => p.text !== text); }
function addPin(pins, text, now) {
    if (typeof text !== "string" || text === "") return pins;
    return [{ text, at: now }].concat(removePin(pins, text)).slice(0, MAX_PINS);
}
// argv writing stdin to the file: only the user can read it (umask 077), never half-written
function writeCmd(file) {
    return ["sh", "-c", 'umask 077; mkdir -p "$(dirname "$1")" && cat > "$1.tmp.$$" && mv -f "$1.tmp.$$" "$1"; s=$?; rm -f "$1.tmp.$$"; exit $s', "sh", file];
}

// 6.26: apps whose copies are never stored while they have the focus (clipboard.excludeApps, globs as
// in game mode's app list — lib/gamemode.js matchApp, passed in from QML)
const _G = (typeof require !== "undefined") ? require("./gamemode.js") : null;
const DEFAULT_EXCLUDE = ["org.keepassxc.KeePassXC", "*keepass*", "Bitwarden", "com.bitwarden.desktop", "1Password", "*1password*", "proton-pass", "Proton Pass", "org.gnome.World.Secrets", "gnome-secrets"];
function excluded(appId, list, match) {
    const m = match || (_G && _G.matchApp);
    return !!appId && Array.isArray(list) && list.length > 0 && !!m && m(appId, list);
}
function excludeList(text) {
    const out = [];
    for (const x of String(text || "").split(",")) { const t = x.trim(); if (t && out.indexOf(t) < 0) out.push(t); }
    return out;
}

if (typeof module !== "undefined") module.exports = { DEFAULT_EXCLUDE, excluded, excludeList, recording, watchCmd, copySecretCmd, MAX_PINS, parsePins, serializePins, isPinned, removePin, addPin, writeCmd };
