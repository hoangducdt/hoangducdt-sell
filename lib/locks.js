// Caps / Num Lock from the keyboard LED files (services/Locks.qml).

// The finder's output (one brightness file per line) → [{ key: "caps" | "num", path }]
function ledPaths(text) {
    return String(text || "").split("\n").map(l => l.trim()).filter(l => l)
        .map(p => ({ key: /::capslock\//.test(p) ? "caps" : /::numlock\//.test(p) ? "num" : "", path: p }))
        .filter(x => x.key);
}

// [{ key, text }] → { caps, num }: on when any keyboard's LED is (brightness > 0)
function state(vals) {
    const out = { caps: false, num: false };
    for (const v of vals || []) if (parseInt(v.text, 10) > 0) out[v.key] = true;
    return out;
}

if (typeof module !== "undefined") module.exports = { ledPaths, state };
