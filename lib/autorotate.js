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

// first: the sensor's first reading — how the device was held at start-up, not a turn: the transform the
// person set in niri stays (audit 10 R3#6)
function plan(orientation, names, locked, first) {
    const t = transform(orientation), out = builtin(names);
    if (first || locked || !t || !out) return null;
    return ["niri", "msg", "output", out, "transform", t];
}

// Whether the panel is meant to turn: a tablet / convertible / detachable (DMI chassis type 30–32), or a
// tablet-mode switch (an input device whose SW bitmask has SW_TABLET_MODE, bit 1). A notebook with an
// accelerometer in its lid is not (audit 10 R3#6).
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
