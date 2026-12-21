function _section(line) {
    const m = /^\s*(?:#\s*)?\[([^\]]+)\]\s*$/.exec(line);
    return m ? m[1] : null;
}
function _kv(line) {
    const m = /^\s*(#\s*)?([^\s=#[][^=]*?)\s*=(.*)$/.exec(line);
    if (!m) return null;
    let v = m[3].trim();
    if (v.length >= 2 && v[0] === '"' && v[v.length - 1] === '"') v = v.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\");
    return { commented: !!m[1], key: m[2], value: v };
}
function _scan(lines) {
    const out = [];
    let sec = "";
    lines.forEach((l, i) => {
        const s = _section(l);
        if (s !== null) { sec = s; return; }
        const kv = _kv(l);
        if (kv) out.push({ i, sec, kv });
    });
    return out;
}

function get(text, section, key, fallback) {
    const rows = _scan(String(text || "").split("\n")).filter(r => r.sec === (section || "") && r.kv.key === key);
    const set = rows.find(r => !r.kv.commented);
    if (set) return set.kv.value;
    if (rows.length) return rows[0].kv.value;
    return fallback === undefined ? "" : fallback;
}

function _fmt(key, value) {
    const v = String(value);
    return key + "=" + (/[\s"\\]/.test(v) ? '"' + v.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"' : v);
}

function set(text, section, key, value) {
    const sec = section || "";
    const lines = String(text || "").split("\n");
    const rows = _scan(lines).filter(r => r.sec === sec && r.kv.key === key);
    const line = _fmt(key, value);
    const hit = rows.find(r => !r.kv.commented) ?? rows[0];
    if (hit) {
        lines[hit.i] = line;
        if (sec) for (let i = hit.i; i >= 0; i--) {
            const s = _section(lines[i]);
            if (s !== null) { if (s === sec) lines[i] = "[" + sec + "]"; break; }
        }
        return lines.join("\n");
    }
    if (!sec) {
        const first = lines.findIndex(l => _section(l) !== null);
        if (first < 0) { while (lines.length && lines[lines.length - 1] === "") lines.pop(); lines.push(line, ""); }
        else lines.splice(first, 0, line, "");
        return lines.join("\n");
    }
    while (lines.length && lines[lines.length - 1] === "") lines.pop();
    lines.push("", "[" + sec + "]", line, "");
    return lines.join("\n");
}

function altShift(text) {
    const rows = _scan(String(text || "").split("\n")).filter(r => !r.kv.commented);
    const list = rows.filter(r => r.sec === "Hotkey/AltTriggerKeys");
    if (list.length) return list.some(r => r.kv.value === "Shift_L");
    return !rows.some(r => r.sec === "Hotkey" && r.kv.key === "AltTriggerKeys");
}
function setAltShift(text, on) {
    let t = set(text, "Hotkey/AltTriggerKeys", "0", on ? "Shift_L" : "");
    if (!on) t = set(t, "Hotkey", "AltTriggerKeys", "");
    return t;
}
function altShiftValue(on) { return { Hotkey: { AltTriggerKeys: on ? { 0: "Shift_L" } : {} } }; }

if (typeof module !== "undefined") module.exports = { get, set, altShift, setAltShift, altShiftValue };
