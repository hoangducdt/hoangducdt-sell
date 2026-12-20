// 6.143.1: RGB / ARGB lighting (docs/6.143.1-rgb-backend.md) — the devices OpenRGB sees, read from
// `openrgb --client … -ld`, and the one client call that sets their modes / colors. OpenRGB's server
// (run by services/Rgb.qml) detects the hardware once; each client call then takes ~50 ms.

// "[Direct] Custom 'Color Shift' Rain" → [{ name, current }] (OpenRGB quotes the names with spaces and
// brackets the active one)
function words(s) {
    const out = [];
    const re = /\[(?:'([^']*)'|([^\]]*))\]|'([^']*)'|(\S+)/g;
    let m;
    while ((m = re.exec(String(s || ""))) !== null) {
        const cur = m[1] !== undefined || m[2] !== undefined;
        const name = (m[1] ?? m[2] ?? m[3] ?? m[4] ?? "").trim();
        if (name) out.push({ name, current: cur });
    }
    return out;
}

// A device's key in the saved settings: its number and its /dev/hidrawN change from boot to boot, so
// the i2c address, else the serial, else the n-th device of that name.
function keyOf(dev, seen) {
    const addr = /address\s+(0x[0-9a-f]+)/i.exec(dev.location || "");
    if (addr) return dev.name + "|" + addr[1].toLowerCase();
    if (dev.serial) return dev.name + "|" + dev.serial;
    seen[dev.name] = (seen[dev.name] || 0) + 1;
    return dev.name + "|#" + seen[dev.name];
}

// `openrgb -ld` → [{ index, name, type, location, serial, modes, current, zones, leds, key }]
function parseDevices(text) {
    const devs = [];
    let d = null;
    for (const line of String(text || "").split("\n")) {
        const h = /^(\d+):\s*(.+?)\s*$/.exec(line);
        if (h) {
            d = { index: Number(h[1]), name: h[2], type: "", location: "", serial: "", modes: [], current: "", zones: [], leds: 0 };
            devs.push(d);
            continue;
        }
        const f = d && /^\s+([A-Za-z]+):\s*(.*?)\s*$/.exec(line);
        if (!f) continue;
        switch (f[1]) {
        case "Type": d.type = f[2]; break;
        case "Location": d.location = f[2]; break;
        case "Serial": d.serial = f[2]; break;
        case "Modes": {
            const w = words(f[2]);
            d.modes = w.map(x => x.name);
            d.current = (w.find(x => x.current) || {}).name || "";
            break;
        }
        case "Zones": d.zones = words(f[2]).map(x => x.name); break;
        case "LEDs": d.leds = words(f[2]).length; break;
        }
    }
    const seen = {};
    for (const x of devs) x.key = keyOf(x, seen);
    return devs;
}

// The name shown: "<name> · <n>" when other devices share it (four RAM sticks)
function label(dev, devs) {
    const same = (devs || []).filter(d => d.name === dev.name);
    return same.length > 1 ? dev.name + " · " + (same.findIndex(d => d.key === dev.key) + 1) : dev.name;
}

// A mode name → the kind of preview it gets (and whether it takes colors)
function kind(mode) {
    const m = String(mode || "");
    if (/^off$/i.test(m)) return "off";
    if (/^(static|direct)$/i.test(m)) return "static";
    if (/rainbow/i.test(m)) return "rainbow";
    if (/spectrum|colou?r shift|cycle/i.test(m)) return "spectrum";
    if (/breath|pulse/i.test(m)) return "breathing";
    if (/flash|flicker|blink|strobe/i.test(m)) return "flashing";
    if (/wave|propagation/i.test(m)) return "wave";
    if (/chase|marquee|sequential|comet/i.test(m)) return "chase";
    return "other";
}
function usesColor(mode) {
    const k = kind(mode);
    if (k === "off" || k === "spectrum" || k === "rainbow") return false;
    if (k === "wave") return /colou?r/i.test(String(mode));
    return true;
}

// "#0af" / "#00aaff" / Qt's "#ff00aaff" → "00AAFF"; anything else → ""
function hex(c) {
    let s = String(c ?? "").trim().replace(/^#/, "");
    if (/^[0-9a-f]{3}$/i.test(s)) s = s.split("").map(x => x + x).join("");
    else if (/^[0-9a-f]{8}$/i.test(s)) s = s.slice(2);
    return /^[0-9a-f]{6}$/i.test(s) ? s.toUpperCase() : "";
}

const MAX_COLORS = 8;
function pct(v, dflt) { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : dflt; }

// A saved setting checked against the device: null when its mode is not one the device has
function clean(s, dev) {
    if (!s || typeof s !== "object" || !dev || !(dev.modes || []).includes(s.mode)) return null;
    const colors = (Array.isArray(s.colors) ? s.colors : []).map(hex).filter(Boolean).slice(0, MAX_COLORS);
    return { mode: s.mode, colors, brightness: pct(s.brightness, 100), speed: pct(s.speed, 50) };
}

// Effects that look the same under each maker's own name, the closest first: "all" + an effect sets
// each device to the one it has (a Corsair RAM's "Rainbow Wave" is an ASUS board's "Spectrum Cycle
// Wave", a Razer's "Wave"); a mode in no group goes only to devices that have it by name
const FAMILIES = [
    ["Off"],
    ["Static", "Direct"],
    ["Breathing", "Color Pulse", "Pulse", "Spectrum Cycle Breathing"],
    ["Flashing", "Flash", "Blinking", "Strobe"],
    ["Spectrum Cycle", "Color Shift", "Spectrum", "Color Cycle", "Gentle Transition"],
    ["Rainbow Wave", "Spectrum Cycle Wave", "Wave", "Color Wave", "Rainbow"],
    ["Chase", "Marquee", "Chase Fade", "Spectrum Cycle Chase"],
];
// The device's own name for mode (any case), or "" when it has nothing like it
function modeFor(mode, dev) {
    const own = (dev && dev.modes) || [], low = String(mode || "").toLowerCase();
    const has = m => own.find(x => x.toLowerCase() === m.toLowerCase()) || "";
    if (has(low)) return has(low);
    const fam = FAMILIES.find(f => f.some(m => m.toLowerCase() === low));
    for (const m of fam || []) if (has(m)) return has(m);
    return "";
}
// A setting made for "all", fitted to one device (its name for the effect), or null
function forDevice(s, dev) {
    const mode = s && typeof s === "object" ? modeFor(s.mode, dev) : "";
    return mode ? clean(Object.assign({}, s, { mode }), dev) : null;
}
// The saved settings with setting (made for "all") on every device that has it or one like it
function allSettings(devs, saved, setting) {
    const out = Object.assign({}, saved || {});
    for (const d of devs || []) { const s = forDevice(setting, d); if (s) out[d.key] = s; }
    return out;
}

// A client of the local server (OpenRGB connects to 127.0.0.1:6742 by itself; adding --client for that
// same server lists every device twice, and --noautoconnect drops both). --nodetect: no detection of
// its own (~8 s).
function client() { return ["openrgb", "--nodetect"]; }
function listArgv() { return client().concat(["-ld"]); }

// Every device that has a setting → one argv (null when there is none); themeColor, when given,
// replaces the colors of the modes that take colors (follow the shell's theme)
function applyArgv(devs, settings, themeColor) {
    const argv = client();
    const theme = themeColor ? hex(themeColor) : "";
    let n = 0;
    for (const dev of devs || []) {
        const s = clean((settings || {})[dev.key], dev);
        if (!s) continue;
        argv.push("-d", String(dev.index), "-m", s.mode);
        const colors = !usesColor(s.mode) ? [] : theme ? [theme] : s.colors;
        if (colors.length) argv.push("-c", colors.join(","));
        argv.push("-b", String(s.brightness), "-s", String(s.speed));
        n++;
    }
    return n ? argv : null;
}

// The saved settings plus, for each device without a valid one, the mode it had when it was read: what
// to set back after offArgv (the lock screen) — else those would stay dark
function withCurrent(devs, saved) {
    const out = Object.assign({}, saved || {});
    for (const d of devs || [])
        if (!clean(out[d.key], d) && d.current && (d.modes || []).includes(d.current)) out[d.key] = { mode: d.current };
    return out;
}

// 6.147: a game profile's effect on every device that has its mode (or one like it), over the saved settings
function overAll(devs, saved, setting) {
    return setting ? allSettings(devs, saved, setting) : saved;
}

// Lights off now? The lock screen is up (rgb.offOnLock) or the machine is going to sleep (rgb.offOnSleep)
function wantDark(o) { return !!((o.locked && o.offOnLock) || (o.asleep && o.offOnSleep)); }

// Every device dark: Off when it has it, else Static / Direct black
function offArgv(devs) {
    const argv = client();
    let n = 0;
    for (const dev of devs || []) {
        const modes = dev.modes || [];
        if (modes.includes("Off")) argv.push("-d", String(dev.index), "-m", "Off");
        else {
            const m = modes.find(x => /^static$/i.test(x)) || modes.find(x => /^direct$/i.test(x));
            if (!m) continue;
            argv.push("-d", String(dev.index), "-m", m, "-c", "000000");
        }
        n++;
    }
    return n ? argv : null;
}

// how a command that sets the lights ended (audit 11 R1#7): "" fine, else its last line, short, or its code
function applyResult(code, stderr) {
    if (code === 0) return "";
    const lines = String(stderr ?? "").split("\n").map(l => l.trim()).filter(l => l);
    const last = lines.length ? lines[lines.length - 1] : "openrgb: " + code;
    return last.length > 120 ? last.slice(0, 119) + "…" : last;
}

if (typeof module !== "undefined") module.exports = { applyResult, words, parseDevices, label, kind, usesColor, hex, clean, listArgv, applyArgv, offArgv, withCurrent, wantDark, overAll, forDevice, allSettings, MAX_COLORS };
