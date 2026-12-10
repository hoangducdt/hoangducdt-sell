// Caps / Num Lock from the keyboard LED files (services/Locks.qml).

// The finder's output (one brightness file per line) → [{ key: "caps" | "num", path }]
function ledPaths(text) {
    return String(text || "").split("\n").map(l => l.trim()).filter(l => l)
        .map(p => ({ key: /::capslock\//.test(p) ? "caps" : /::numlock\//.test(p) ? "num" : "", path: p }))
        .filter(x => x.key);
}

// One LED file per key: the kernel lights every keyboard's together, so the first one tells.
function onePerKey(paths) {
    const seen = {};
    return (paths || []).filter(p => !seen[p.key] && (seen[p.key] = true));
}

// [{ key, text }] → { caps, num }: on when any keyboard's LED is (brightness > 0)
function state(vals) {
    const out = { caps: false, num: false };
    for (const v of vals || []) if (parseInt(v.text, 10) > 0) out[v.key] = true;
    return out;
}

// How often the LEDs are read: fast while keys are being pressed, slow after INPUT_IDLE_S without
// input (a Caps Lock press ends that idle at once — the fast poll is back before the LED changes;
// slow, not stopped: a program can still set the LEDs). Audit 6 R5#P2: the 400 ms poll was ~85 %
// of the shell's wakeups at rest.
const INPUT_IDLE_S = 5;
function pollInterval(idle) { return idle ? 5000 : 400; }

if (typeof module !== "undefined") module.exports = { ledPaths, onePerKey, state, INPUT_IDLE_S, pollInterval };
