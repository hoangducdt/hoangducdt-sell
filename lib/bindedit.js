// 6.53: changing the shell's own shortcuts from Settings — shortcuts.keys { "<key in sell.kdl>":
// "<new key>" | "" (off) }, applied by lib/binds.js shellBinds into the generated sell-binds.kdl
// (the user's niri files are never written). Here: is a key well formed, does it clash, and the
// niri name of a key pressed in the editor.

const _MODS = { mod: 1, super: 1, win: 1, ctrl: 1, control: 1, alt: 1, shift: 1, iso_level3_shift: 1, mod3: 1, mod5: 1 };

function valid(k) {
    const parts = String(k || "").split("+");
    if (parts.some(p => !/^[A-Za-z0-9_]+$/.test(p))) return false;
    const key = parts.pop();
    return !_MODS[key.toLowerCase()] && parts.every(p => _MODS[p.toLowerCase()]);
}

const _norm = (typeof require !== "undefined") ? require("./binds.js").normKey : null;

// key wanted for the shell bind `own` (its key in sell.kdl) → the bind holding it, or null.
// sell / user: listBinds() of sell.kdl / the user's config; keys: shortcuts.keys now.
function conflict(key, own, sell, user, keys, normKey) {
    const norm = normKey || _norm;
    const want = norm(key);
    const ks = keys || {};
    for (const b of sell || []) {
        if (b.key === own) continue;
        const k = Object.prototype.hasOwnProperty.call(ks, b.key) ? ks[b.key] : b.key;
        if (k && norm(k) === want) return { who: "shell", key: k, action: b.action };
    }
    for (const b of user || []) if (norm(b.key) === want) return { who: "user", key: b.key, action: b.action };
    return null;
}

// Qt key event → niri key name ("" while only modifiers are held)
const _QT = {
    0x01000000: "Escape", 0x01000001: "Tab", 0x01000003: "BackSpace", 0x01000004: "Return", 0x01000005: "KP_Enter",
    0x01000006: "Insert", 0x01000007: "Delete", 0x01000009: "Print", 0x01000010: "Home", 0x01000011: "End",
    0x01000012: "Left", 0x01000013: "Up", 0x01000014: "Right", 0x01000015: "Down", 0x01000016: "Page_Up", 0x01000017: "Page_Down",
    0x20: "space", 0x2c: "comma", 0x2e: "period", 0x2f: "slash", 0x2d: "minus", 0x3d: "equal", 0x5b: "bracketleft",
    0x5d: "bracketright", 0x3b: "semicolon", 0x27: "apostrophe", 0x60: "grave", 0x5c: "backslash"
};
function fromEvent(key, mods) {
    let name = _QT[key];
    if (!name && key >= 0x41 && key <= 0x5a) name = String.fromCharCode(key);
    else if (!name && key >= 0x30 && key <= 0x39) name = String.fromCharCode(key);
    else if (!name && key >= 0x01000030 && key <= 0x01000052) name = "F" + (key - 0x01000030 + 1);
    if (!name) return "";
    const m = mods || 0, out = [];
    if (m & 0x10000000) out.push("Mod");
    if (m & 0x04000000) out.push("Ctrl");
    if (m & 0x08000000) out.push("Alt");
    if (m & 0x02000000) out.push("Shift");
    return out.concat([name]).join("+");
}

// niri itself decides whether a key name exists (xkb names are many): a temp config holding just
// this bind, validated — so a key niri refuses never reaches sell-binds.kdl (which it would break)
function checkArgv(key) {
    if (!valid(key)) return null;
    return ["sh", "-c", 'f=$(mktemp) || exit 1; printf \'binds {\\n    %s { spawn "true"; }\\n}\\n\' "$1" > "$f"; niri validate -c "$f" >/dev/null 2>&1; r=$?; rm -f "$f"; exit $r', "sh", key];
}

// 6.53.1: a user bind (listBinds of its own file: key, start, raw) given a new key, in that file's
// text → the new text, or null if the text there is no longer that bind (changed meanwhile)
function rekey(text, b, key) {
    const s = String(text || "");
    if (!valid(key) || !b || s.slice(b.start, b.start + b.raw.length) !== b.raw || b.raw.indexOf(b.key) !== 0) return null;
    return s.slice(0, b.start) + key + s.slice(b.start + b.key.length);
}

if (typeof module !== "undefined") module.exports = { valid, conflict, fromEvent, checkArgv, rekey };
