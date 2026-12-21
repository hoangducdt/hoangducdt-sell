function parseLine(l) {
    const s = String(l || "");
    if (/^=== No accelerometer/.test(s)) return { sensor: false };
    let m = /^=== Has accelerometer \(orientation: ([a-z-]+)/.exec(s);
    if (m) return { sensor: true, orientation: m[1] };
    m = /Accelerometer orientation changed: ([a-z-]+)/.exec(s);
    return m ? { orientation: m[1] } : null;
}

const T = { "normal": "normal", "left-up": "90", "bottom-up": "180", "right-up": "270" };
function transform(o) { return T[o] || null; }

function builtin(names) { return (names || []).find(n => /^(eDP|LVDS|DSI)-/.test(n)) || ""; }

function plan(orientation, names, locked, first) {
    const t = transform(orientation), out = builtin(names);
    if (first || locked || !t || !out) return null;
    return ["niri", "msg", "output", out, "transform", t];
}

function rotatable(chassis, devices) {
    if (/^(30|31|32)$/.test(String(chassis || "").trim())) return true;
    return String(devices || "").split("\n").some(l => {
        const m = /^B: SW=([0-9a-f ]+)$/i.exec(l.trim());
        if (!m) return false;
        const words = m[1].trim().split(/\s+/);
        return (parseInt(words[words.length - 1], 16) & 2) !== 0;
    });
}

if (typeof module !== "undefined") module.exports = { parseLine, transform, builtin, plan, rotatable };
