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

function keyOf(dev, seen) {
    const addr = /address\s+(0x[0-9a-f]+)/i.exec(dev.location || "");
    if (addr) return dev.name + "|" + addr[1].toLowerCase();
    if (dev.serial) return dev.name + "|" + dev.serial;
    seen[dev.name] = (seen[dev.name] || 0) + 1;
    return dev.name + "|#" + seen[dev.name];
}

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

function label(dev, devs) {
    const same = (devs || []).filter(d => d.name === dev.name);
    return same.length > 1 ? dev.name + " · " + (same.findIndex(d => d.key === dev.key) + 1) : dev.name;
}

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

function hex(c) {
    let s = String(c ?? "").trim().replace(/^#/, "");
    if (/^[0-9a-f]{3}$/i.test(s)) s = s.split("").map(x => x + x).join("");
    else if (/^[0-9a-f]{8}$/i.test(s)) s = s.slice(2);
    return /^[0-9a-f]{6}$/i.test(s) ? s.toUpperCase() : "";
}

const MAX_COLORS = 8;
function pct(v, dflt) { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : dflt; }

function clean(s, dev) {
    if (!s || typeof s !== "object" || !dev || !(dev.modes || []).includes(s.mode)) return null;
    const colors = (Array.isArray(s.colors) ? s.colors : []).map(hex).filter(Boolean).slice(0, MAX_COLORS);
    return { mode: s.mode, colors, brightness: pct(s.brightness, 100), speed: pct(s.speed, 50) };
}

const FAMILIES = [
    ["Off"],
    ["Static", "Direct"],
    ["Breathing", "Color Pulse", "Pulse", "Spectrum Cycle Breathing"],
    ["Flashing", "Flash", "Blinking", "Strobe"],
    ["Spectrum Cycle", "Color Shift", "Spectrum", "Color Cycle", "Gentle Transition"],
    ["Rainbow Wave", "Spectrum Cycle Wave", "Wave", "Color Wave", "Rainbow"],
    ["Chase", "Marquee", "Chase Fade", "Spectrum Cycle Chase"],
];
function modeFor(mode, dev) {
    const own = (dev && dev.modes) || [], low = String(mode || "").toLowerCase();
    const has = m => own.find(x => x.toLowerCase() === m.toLowerCase()) || "";
    if (has(low)) return has(low);
    const fam = FAMILIES.find(f => f.some(m => m.toLowerCase() === low));
    for (const m of fam || []) if (has(m)) return has(m);
    return "";
}
function forDevice(s, dev) {
    const mode = s && typeof s === "object" ? modeFor(s.mode, dev) : "";
    return mode ? clean(Object.assign({}, s, { mode }), dev) : null;
}
function allSettings(devs, saved, setting) {
    const out = Object.assign({}, saved || {});
    for (const d of devs || []) { const s = forDevice(setting, d); if (s) out[d.key] = s; }
    return out;
}

function client() { return ["openrgb", "--nodetect"]; }
function listArgv() { return client().concat(["-ld"]); }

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

function withCurrent(devs, saved) {
    const out = Object.assign({}, saved || {});
    for (const d of devs || [])
        if (!clean(out[d.key], d) && d.current && (d.modes || []).includes(d.current)) out[d.key] = { mode: d.current };
    return out;
}

function overAll(devs, saved, setting) {
    return setting ? allSettings(devs, saved, setting) : saved;
}

function wantDark(o) { return !!((o.locked && o.offOnLock) || (o.asleep && o.offOnSleep)); }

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

function applyResult(code, stderr) {
    if (code === 0) return "";
    const lines = String(stderr ?? "").split("\n").map(l => l.trim()).filter(l => l);
    const last = lines.length ? lines[lines.length - 1] : "openrgb: " + code;
    return last.length > 120 ? last.slice(0, 119) + "…" : last;
}

if (typeof module !== "undefined") module.exports = { applyResult, words, parseDevices, label, kind, usesColor, hex, clean, listArgv, applyArgv, offArgv, withCurrent, wantDark, overAll, forDevice, allSettings, MAX_COLORS };
