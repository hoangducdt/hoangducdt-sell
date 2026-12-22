const _MODS = { mod: 1, super: 1, win: 1, ctrl: 1, control: 1, alt: 1, shift: 1, iso_level3_shift: 1, mod3: 1, mod5: 1 };

function valid(k) {
    const parts = String(k || "").split("+");
    if (parts.some(p => !/^[A-Za-z0-9_]+$/.test(p))) return false;
    const key = parts.pop();
    return !_MODS[key.toLowerCase()] && parts.every(p => _MODS[p.toLowerCase()]);
}

const _norm = (typeof require !== "undefined") ? require("./binds.js").normKey : null;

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

function checkArgv(key) {
    if (!valid(key)) return null;
    return ["sh", "-c", 'f=$(mktemp) || exit 1; printf \'binds {\\n    %s { spawn "true"; }\\n}\\n\' "$1" > "$f"; niri validate -c "$f" >/dev/null 2>&1; r=$?; rm -f "$f"; exit $r', "sh", key];
}

function rekey(text, b, key) {
    const s = String(text || "");
    if (!valid(key) || !b || s.slice(b.start, b.start + b.raw.length) !== b.raw || b.raw.indexOf(b.key) !== 0) return null;
    return s.slice(0, b.start) + key + s.slice(b.start + b.key.length);
}

function kdlStr(s) {
    return '"' + String(s).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
}
const ARG = { "focus-workspace": "workspace", "move-column-to-workspace": "workspace", "move-window-to-workspace": "workspace", "set-column-width": "size", "set-window-height": "size", "switch-layout": "layout" };
function niriBody(name, arg) {
    if (!/^[a-z][a-z-]*$/.test(String(name || ""))) return "";
    const kind = ARG[name], a = String(arg || "").trim();
    if (!kind) return name;
    if (kind === "layout") return name + (a === "prev" ? ' "prev"' : ' "next"');
    if (kind === "size") return /^[+-]?\d+(\.\d+)?%?$/.test(a) ? name + " " + kdlStr(a) : "";
    return a ? name + " " + (/^\d{1,3}$/.test(a) ? a : kdlStr(a)) : "";
}
function argvBody(argv) {
    const l = (argv || []).map(String);
    return l.length && l[0].trim() ? "spawn " + l.map(kdlStr).join(" ") : "";
}
function shellBody(action) {
    const w = String(action || "").split(" ").filter(x => x);
    return w.length > 1 ? argvBody(["qs", "-c", "hoangducdt", "ipc", "call"].concat(w)) : "";
}
function commandBody(text) {
    const t = String(text || "").trim();
    return t ? "spawn-sh " + kdlStr(t) : "";
}
function bindLine(key, body, title) {
    if (!valid(key) || !body) return "";
    const t = String(title || "").trim();
    const once = /^spawn/.test(body) && !/"(up|down|next|prev)"$/.test(body);
    return key + (once ? " repeat=false" : "") + (t ? " hotkey-overlay-title=" + kdlStr(t) : "") + " { " + body + "; }";
}
function addBind(text, line, K) {
    const s = String(text || "");
    if (!line) return null;
    if (K.find(K.parse(s), ["binds"])) return K.add(s, ["binds"], line);
    return s.replace(/\s*$/, "") + (s.trim() ? "\n\n" : "") + "binds {\n    " + line + "\n}\n";
}
function removeBind(text, b) {
    const s = String(text || "");
    if (!b || !b.raw || s.slice(b.start, b.start + b.raw.length) !== b.raw) return null;
    const end = b.start + b.raw.length, ls = s.lastIndexOf("\n", b.start - 1) + 1;
    const nl = s.indexOf("\n", end), le = nl < 0 ? s.length : nl;
    if (/^[ \t]*$/.test(s.slice(ls, b.start)) && /^[ \t]*;?[ \t]*(\/\/.*)?\r?$/.test(s.slice(end, le))) return s.slice(0, ls) + s.slice(Math.min(s.length, le + 1));
    return s.slice(0, b.start) + s.slice(end).replace(/^[ \t]*;?[ \t]*/, "");
}
function homeFile(binds, files) {
    const n = {};
    for (const b of binds || []) n[b.file] = (n[b.file] || 0) + 1;
    return Object.keys(n).sort((x, y) => n[y] - n[x])[0] || (files || [])[0] || "";
}

if (typeof module !== "undefined") module.exports = { valid, conflict, fromEvent, checkArgv, rekey, kdlStr, ARG, niriBody, argvBody, shellBody, commandBody, bindLine, addBind, removeBind, homeFile };
