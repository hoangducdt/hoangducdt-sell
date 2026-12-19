// Parse ddcutil output.

function parseDetect(text) {
    const out = [];
    for (const block of String(text).split(/\n\s*\n/)) {
        if (!/^Display \d+/m.test(block)) continue;
        const bus = block.match(/I2C bus:\s*\/dev\/i2c-(\d+)/);
        const drm = block.match(/DRM connector:\s*card\d+-(\S+)/);
        if (!bus || !drm) continue;
        const mon = block.match(/Monitor:\s*[^:]*:([^:]*):/);
        out.push({ output: drm[1], bus: parseInt(bus[1]), model: mon ? mon[1].trim() : "" });
    }
    return out;
}

function parseVcp(text) {
    const m = String(text).match(/VCP\s+\w+\s+C\s+(\d+)\s+(\d+)/);
    return m ? { value: parseInt(m[1]), max: parseInt(m[2]) } : null;
}

// Laptop panels: "<name> <max_brightness> <brightness>" per /sys/class/backlight entry, put on the
// internal output from `niri msg --json outputs` (eDP / LVDS / DSI; "" when niri doesn't say).
// Same shape as a DDC display, with bus -1 and the backlight's name (written with brightnessctl).
function backlights(text, outputsJson) {
    let outs = {};
    try { outs = JSON.parse(outputsJson || "{}") || {}; } catch (e) { /* bad JSON: no outputs */ }
    const internal = Object.values(outs).find(o => /^(eDP|LVDS|DSI)-/.test(o.name || ""));
    return String(text || "").split("\n").map(l => l.trim().split(/\s+/)).filter(f => f.length === 3 && f[0])
        .map((f, i) => ({
            output: i === 0 && internal ? internal.name : "",
            bus: -1,
            model: i === 0 && internal ? [internal.make, internal.model].filter(x => x).join(" ") : f[0],
            backlight: f[0],
            value: Math.round(parseInt(f[2], 10) * 100 / Math.max(1, parseInt(f[1], 10)))
        }));
}

// Displays whose output is plugged in now (`names`: the connected outputs; empty — not known yet — keeps all).
function connected(displays, names) {
    if (!names || !names.length) return displays.slice();
    return displays.filter(d => names.indexOf(d.output) >= 0);
}

if (typeof module !== "undefined") module.exports = { parseDetect, parseVcp, backlights, connected };
