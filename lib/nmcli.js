// Parse nmcli terse (-t) output.

function splitTerse(line) {
    const out = [];
    let cur = "";
    for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (c === "\\" && i + 1 < line.length) { cur += line[++i]; continue; }
        if (c === ":") { out.push(cur); cur = ""; continue; }
        cur += c;
    }
    out.push(cur);
    return out;
}

// Fields: IN-USE,SSID,SIGNAL,SECURITY,BSSID
function parseWifiList(text) {
    const best = {};
    for (const line of String(text).split("\n")) {
        if (!line.trim()) continue;
        const [inUse, ssid, signal, security] = splitTerse(line);
        if (!ssid) continue;
        const n = { ssid, signal: parseInt(signal) || 0, secure: !!(security && security.trim() && security.trim() !== "--"), active: inUse.trim() === "*" };
        const prev = best[ssid];
        if (!prev) best[ssid] = n;
        else best[ssid] = { ssid, signal: Math.max(prev.signal, n.signal), secure: prev.secure || n.secure, active: prev.active || n.active };
    }
    return Object.keys(best).map(k => best[k]).sort((a, b) => (b.active - a.active) || (b.signal - a.signal));
}

// `nmcli -t -f DEVICE,TYPE,STATE,CONNECTION device` → the ethernet and Wi-Fi cards
function parseDevices(text) {
    const out = [];
    for (const line of String(text || "").split("\n")) {
        if (!line.trim()) continue;
        const [dev, type, state, conn] = splitTerse(line);
        if (type !== "ethernet" && type !== "wifi") continue;
        out.push({ dev, type, connected: state === "connected", conn: conn || "" });
    }
    return out;
}

// The card the Internet goes through: the default route with the lowest metric (`ip -o route show
// default`); without a route, a connected cable before a connected Wi-Fi. null when nothing is up.
function primaryDevice(devices, routeText) {
    const up = (devices || []).filter(d => d.connected);
    let best = null, bestMetric = Infinity;
    for (const l of String(routeText || "").split("\n")) {
        const dev = /\bdev (\S+)/.exec(l), m = /\bmetric (\d+)/.exec(l);
        if (!dev) continue;
        const metric = m ? parseInt(m[1], 10) : 0;
        const d = up.find(x => x.dev === dev[1]);
        if (d && metric < bestMetric) { best = d; bestMetric = metric; }
    }
    return best || up.find(d => d.type === "ethernet") || up[0] || null;
}

if (typeof module !== "undefined") module.exports = { splitTerse, parseWifiList, parseDevices, primaryDevice };
