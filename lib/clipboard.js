function recording(available, paused) { return !!available && !paused; }

function watchCmd(type, skipFile, max) {
    const n = maxItems(max);
    return ["wl-paste", "--type", type, "--watch", "sh", "-c",
            '[ "${CLIPBOARD_STATE:-}" = sensitive ] && exit 0; [ -n "${1:-}" ] && [ -e "$1" ] && exit 0; '
            + 'if [ -n "${2:-}" ]; then exec cliphist -max-items "$2" store; fi; exec cliphist store', "sh", skipFile || "", n > 0 ? String(n) : ""];
}

function maxItems(x) {
    const n = Math.round(Number(x));
    return isFinite(n) && n > 0 ? Math.max(10, Math.min(5000, n)) : 0;
}

function keepCmd(mark, skip) {
    return ["wl-paste", "--watch", "sh", "-c",
            'case "${CLIPBOARD_STATE:-data}" in '
            + 'nil) [ -e "$1" ] || exit 0; rm -f -- "$1"; cliphist list | head -n 1 | cliphist decode | wl-copy ;; '
            + 'data) cat >/dev/null; if [ -n "${2:-}" ] && [ -e "$2" ]; then rm -f -- "$1"; else : > "$1"; fi ;; '
            + '*) cat >/dev/null; rm -f -- "$1" ;; esac', "sh", mark, skip || ""];
}

function copyTextArgv() { return ["wl-copy"]; }

function copyTextCmd(text) {
    return { command: ["sh", "-c", 'printf %s "$SELL_TEXT" | exec wl-copy', "sh"], environment: { SELL_TEXT: String(text) } };
}

function copySecretCmd(text) {
    return { command: ["sh", "-c", 'printf %s "$SELL_SECRET" | wl-copy --sensitive 2>/dev/null && exit 0; printf %s "$SELL_SECRET" | wl-copy || exit 1; '
        + 'command -v cliphist >/dev/null 2>&1 || exit 0; i=0; '
        + 'while [ $i -lt 5 ]; do sleep 0.4; i=$((i+1)); '
        + 'l=$(cliphist list 2>/dev/null | awk -F "\\t" \'$2"" == ENVIRON["SELL_SECRET"]""\'); '
        + '[ -n "$l" ] && { printf "%s\\n" "$l" | cliphist delete; exit 0; }; done'],
        environment: { SELL_SECRET: String(text) } };
}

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
const EDIT_MAX = 20000;
function editable(text) { return typeof text === "string" && text !== "" && text.length < EDIT_MAX; }
function idOnly(line) { return String(line).split("\t")[0] + "\t"; }
function editSaveCmd(line, text) {
    return { command: ["sh", "-c", 'printf %s "$SELL_TEXT" | cliphist store && printf %s "$1" | cliphist delete', "sh", idOnly(line)], environment: { SELL_TEXT: String(text) } };
}
function replacePin(pins, oldText, newText) {
    const list = pins || [];
    if (typeof newText !== "string" || newText === "" || newText === oldText || !isPinned(list, oldText)) return list;
    return list.filter(p => p.text !== newText).map(p => p.text === oldText ? { text: newText, at: p.at } : p);
}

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

function deleteKey(row) {
    if (row && row.pin && row.pin.id) return "pin:" + row.pin.id;
    if (row && row.pin && typeof row.pin.text === "string") return "pin:" + row.pin.text;
    if (row && row.clip && row.clip.id !== undefined) return "clip:" + row.clip.id;
    return "";
}

if (typeof module !== "undefined") module.exports = { idOnly, EDIT_MAX, editable, editSaveCmd, replacePin, deleteKey, DEFAULT_EXCLUDE, excluded, excludeList, recording, watchCmd, maxItems, keepCmd, copyTextArgv, copyTextCmd, copySecretCmd, MAX_PINS, parsePins, serializePins, isPinned, removePin, addPin };
