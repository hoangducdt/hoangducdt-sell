// 6.152: RGB lights that react (docs/6.152-rgb-reactive.md) — to the music (Cava), to the CPU / GPU
// temperature, and a flash on a notification / a gamepad's battery running low, a slow red pulse while
// the screen is recorded. Only devices with a Direct mode (they take colours streamed to them:
// scripts/rgb-direct.py, one connection to OpenRGB's server). Pure logic: what colour, and when to send it.

const MODES = ["off", "music", "temp"];
function settings(cfg) {
    const c = cfg || {};
    return { mode: MODES.indexOf(c.mode) >= 0 ? c.mode : "off", notify: c.notify === true, padLow: c.padLow === true,
             recording: c.recording === true };
}

function _hex(r, g, b) {
    return [r, g, b].map(v => ("0" + Math.max(0, Math.min(255, Math.round(v))).toString(16)).slice(-2)).join("").toUpperCase();
}
function _rgb(hex) {
    const s = String(hex || "").replace(/^#/, "");
    const h = /^[0-9a-f]{8}$/i.test(s) ? s.slice(2) : s;   // (Qt's #AARRGGBB)
    if (!/^[0-9a-f]{6}$/i.test(h)) return null;
    return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
}
function scale(hex, f) {
    const c = _rgb(hex);
    if (!c) return "000000";
    const k = Math.max(0, Math.min(1, Number(f) || 0));
    return _hex(c[0] * k, c[1] * k, c[2] * k);
}
// green (≤ lo) → yellow → red (≥ hi), by hue
function tempColor(t, lo = 45, hi = 85) {
    const x = Math.max(0, Math.min(1, ((Number(t) || 0) - lo) / (hi - lo)));
    const hue = 120 * (1 - x) / 60;   // (sector of the HSV hexagon: 2 green … 0 red)
    return hue >= 1 ? _hex(255 * (2 - hue), 255, 0) : _hex(255, 255 * hue, 0);
}
// the hotter of CPU / GPU (−1 or less: not read)
function hottest(cpu, gpu) {
    const l = [cpu, gpu].map(Number).filter(v => Number.isFinite(v) && v > 0);
    return l.length ? Math.max(...l) : -1;
}
// Cava's bars (0…1) → a level, smoothed: up at once, down slowly (no flicker between beats)
function level(values, prev) {
    const v = Array.isArray(values) ? values.filter(x => Number.isFinite(x)) : [];
    const now = v.length ? Math.min(1, v.reduce((a, b) => a + b, 0) / v.length * 2.5) : 0;
    const p = Number(prev) || 0;
    return now >= p ? now : Math.max(now, p * 0.8);
}

const FLASH_MS = 900, FLASH_ON = 150;   // three flashes
const PULSE_MS = 2000;
// the colour of a frame (null: nothing reacts now — the lights keep their own setting).
// in: { now, mode, base (hex), level, temp, flash: { at, color } | null, recording }
function frame(i) {
    if (i.flash && i.now - i.flash.at >= 0 && i.now - i.flash.at < FLASH_MS)
        return Math.floor((i.now - i.flash.at) / FLASH_ON) % 2 === 0 ? (_rgb(i.flash.color) ? scale(i.flash.color, 1) : "FFFFFF") : "000000";
    if (i.recording) return scale("FF0000", 0.2 + 0.8 * (0.5 - 0.5 * Math.cos(2 * Math.PI * (i.now % PULSE_MS) / PULSE_MS)));
    if (i.mode === "music") return scale(i.base, 0.08 + 0.92 * Math.max(0, Math.min(1, Number(i.level) || 0)));
    if (i.mode === "temp") return i.temp > 0 ? tempColor(i.temp) : null;
    return null;
}
// how often a frame is worked out: fast while something moves, slow for the temperature
function tickMs(i) {
    if (i.flash || i.recording || i.mode === "music") return 66;
    return i.mode === "temp" ? 2000 : 0;
}

// send this colour? Not the same as the last one sent, and not sooner than minMs after it (a colour held
// back is sent by a later frame)
function due(last, color, now, minMs) {
    if (!color) return false;
    if (!last) return true;
    return color !== last.color && now - last.at >= (minMs || 0);
}

// the devices that take streamed colours: a Direct mode and LEDs
function directDevices(devs) { return (devs || []).filter(d => (d.modes || []).includes("Direct") && d.leds > 0); }
// put them in Direct once (OpenRGB's client), before streaming
function directArgv(devs) {
    const l = directDevices(devs);
    if (!l.length) return null;
    const argv = ["openrgb", "--nodetect"];
    for (const d of l) argv.push("-d", String(d.index), "-m", "Direct");
    return argv;
}
// one line for scripts/rgb-direct.py: "<index>:<leds>:<RRGGBB> …"
function line(devs, color) {
    const c = /^[0-9A-F]{6}$/.test(String(color)) ? color : "000000";
    return directDevices(devs).map(d => d.index + ":" + d.leds + ":" + c).join(" ");
}

if (typeof module !== "undefined") module.exports = { MODES, settings, scale, tempColor, hottest, level, frame, tickMs, due, directDevices, directArgv, line, FLASH_MS };
