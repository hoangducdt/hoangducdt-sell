// 6.52.2: auto-rotation — iio-sensor-proxy's `monitor-sensor --accel` lines → the built-in panel's
// niri output transform (`niri msg output … transform`, not saved to the niri config). The rotation
// lock (display.rotationLock) keeps the current transform.

function parseLine(l) {
    const s = String(l || "");
    if (/^=== No accelerometer/.test(s)) return { sensor: false };
    let m = /^=== Has accelerometer \(orientation: ([a-z-]+)/.exec(s);
    if (m) return { sensor: true, orientation: m[1] };
    m = /Accelerometer orientation changed: ([a-z-]+)/.exec(s);
    return m ? { orientation: m[1] } : null;
}

// niri's transforms turn counter-clockwise, as the sensor's names expect
const T = { "normal": "normal", "left-up": "90", "bottom-up": "180", "right-up": "270" };
function transform(o) { return T[o] || null; }

function builtin(names) { return (names || []).find(n => /^(eDP|LVDS|DSI)-/.test(n)) || ""; }

function plan(orientation, names, locked) {
    const t = transform(orientation), out = builtin(names);
    if (locked || !t || !out) return null;
    return ["niri", "msg", "output", out, "transform", t];
}

if (typeof module !== "undefined") module.exports = { parseLine, transform, builtin, plan };
