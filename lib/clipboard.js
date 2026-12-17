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
// 6.88: `max` (maxItems below) > 0 → cliphist keeps at most that many entries (0 = its own default)
function watchCmd(type, skipFile, max) {
    const n = maxItems(max);
    return ["wl-paste", "--type", type, "--watch", "sh", "-c",
            '[ "${CLIPBOARD_STATE:-}" = sensitive ] && exit 0; [ -n "${1:-}" ] && [ -e "$1" ] && exit 0; '
            + 'if [ -n "${2:-}" ]; then exec cliphist -max-items "$2" store; fi; exec cliphist store', "sh", skipFile || "", n > 0 ? String(n) : ""];
}

// 6.88: clipboard.maxItems → entries cliphist keeps: 0 = its own limit (750), else 10 – 5000
function maxItems(x) {
    const n = Math.round(Number(x));
    return isFinite(n) && n > 0 ? Math.max(10, Math.min(5000, n)) : 0;
}

// 6.88 (clipboard.keepOnClose): on Wayland the clipboard empties when the app that copied closes.
// This watcher marks (`mark` file) each copy the history stored; the clipboard emptied ("nil") after
// one → the newest history entry is copied again, once. A secret (sensitive), a copy made while an
// excluded app had the focus (`skip` file) or an explicit clear drops the mark: nothing comes back.
function keepCmd(mark, skip) {
    return ["wl-paste", "--watch", "sh", "-c",
            'case "${CLIPBOARD_STATE:-data}" in '
            + 'nil) [ -e "$1" ] || exit 0; rm -f -- "$1"; cliphist list | head -n 1 | cliphist decode | wl-copy ;; '
            + 'data) cat >/dev/null; if [ -n "${2:-}" ] && [ -e "$2" ]; then rm -f -- "$1"; else : > "$1"; fi ;; '
            + '*) cat >/dev/null; rm -f -- "$1" ;; esac', "sh", mark, skip || ""];
}

// Copy a text: in the environment (only its owner reads /proc/<pid>/environ) and to wl-copy on stdin —
// never in argv, which every user reads for as long as wl-copy serves it (audit 10 R2#13)
function copyTextCmd(text) {
    return { command: ["sh", "-c", 'printf %s "$SELL_TEXT" | exec wl-copy', "sh"], environment: { SELL_TEXT: String(text) } };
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
// 6.123.1: edit a text entry — cliphist can't change one in place: the new text is stored (the newest)
// and only then the old entry deleted; text and line go as arguments, never into the script
const EDIT_MAX = 20000;   // the launcher decodes at most this much (head -c): a text this long may be cut
function editable(text) { return typeof text === "string" && text !== "" && text.length < EDIT_MAX; }
function editSaveCmd(line, text) {
    return ["sh", "-c", 'printf "%s" "$2" | cliphist store && printf "%s" "$1" | cliphist delete', "sh", String(line), String(text)];
}
// a pin edited in place: same position and time; a text already pinned elsewhere is merged into it
function replacePin(pins, oldText, newText) {
    const list = pins || [];
    if (typeof newText !== "string" || newText === "" || newText === oldText || !isPinned(list, oldText)) return list;
    return list.filter(p => p.text !== newText).map(p => p.text === oldText ? { text: newText, at: p.at } : p);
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

// 6.88 (clipboard.confirmDelete): the launcher row a Delete arms; a second Delete on the same one deletes
function deleteKey(row) {
    if (row && row.pin && typeof row.pin.text === "string") return "pin:" + row.pin.text;
    if (row && row.clip && row.clip.id !== undefined) return "clip:" + row.clip.id;
    return "";
}

if (typeof module !== "undefined") module.exports = { EDIT_MAX, editable, editSaveCmd, replacePin, deleteKey, DEFAULT_EXCLUDE, excluded, excludeList, recording, watchCmd, maxItems, keepCmd, copyTextCmd, copySecretCmd, MAX_PINS, parsePins, serializePins, isPinned, removePin, addPin };
