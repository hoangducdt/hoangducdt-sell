// Clipboard history (services/Clipboard.qml) — the parts with no Qt in them (5.57).
//
// Secrets: a password manager offers its copy with the MIME type x-kde-passwordManagerHint=secret;
// wl-paste --watch (wl-clipboard 2.3+) then runs the command with CLIPBOARD_STATE=sensitive. The
// watcher skips those itself, whatever cliphist version is installed (older wl-clipboard marks
// nothing: everything is stored, as before).
function watchCmd(type) {
    return ["wl-paste", "--type", type, "--watch", "sh", "-c", '[ "${CLIPBOARD_STATE:-}" = sensitive ] && exit 0; exec cliphist store'];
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

if (typeof module !== "undefined") module.exports = { watchCmd, MAX_PINS, parsePins, serializePins, isPinned, removePin, addPin, writeCmd };
