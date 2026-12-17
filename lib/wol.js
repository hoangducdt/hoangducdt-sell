// 6.154: Wake-on-LAN (docs/6.154-wake-on-lan.md) — the machines saved (config wol.machines: { name, mac,
// broadcast, port }), a magic packet (6 × FF, then the MAC 16 times) sent by UDP through socat. Pure logic.

// "aa:bb:cc:dd:ee:ff", "AA-BB-…", "aabb.ccdd.eeff", "aabbccddeeff" → "aa:bb:cc:dd:ee:ff"; anything else → null
function parseMac(s) {
    const t = String(s || "").trim().toLowerCase();
    let hex = null;
    if (/^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/.test(t) && new Set(t.replace(/[0-9a-f]/g, "")).size === 1) hex = t.replace(/[:-]/g, "");
    else if (/^[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4}$/.test(t)) hex = t.replace(/\./g, "");
    else if (/^[0-9a-f]{12}$/.test(t)) hex = t;
    if (!hex || hex === "000000000000" || hex === "ffffffffffff") return null;
    return hex.match(/../g).join(":");
}
// an IPv4 address (a broadcast one, usually)
function validIp(s) {
    const p = String(s || "").trim().split(".");
    return p.length === 4 && p.every(x => /^\d{1,3}$/.test(x) && Number(x) <= 255);
}
const DEFAULT_BROADCAST = "255.255.255.255";
// a machine as typed: "<MAC> [broadcast][:port]" → { mac, broadcast, port } or null
function parseTarget(s) {
    const w = String(s || "").trim().split(/\s+/);
    const mac = parseMac(w[0]);
    if (!mac || w.length > 2) return null;
    let broadcast = DEFAULT_BROADCAST, port = 9;
    if (w[1]) {
        const m = /^([\d.]+)(?::(\d{1,5}))?$/.exec(w[1]);
        if (!m || !validIp(m[1])) return null;
        broadcast = m[1];
        if (m[2]) { port = Number(m[2]); if (port < 1 || port > 65535) return null; }
    }
    return { mac, broadcast, port };
}
function targetText(m) { return m.mac + (m.broadcast !== DEFAULT_BROADCAST || m.port !== 9 ? " " + m.broadcast + (m.port !== 9 ? ":" + m.port : "") : ""); }
// the saved list, cleaned: names unique and set, valid MACs only
function cleanList(list) {
    const out = [];
    for (const x of Array.isArray(list) ? list : []) {
        const t = x && parseTarget([x.mac, x.broadcast ? x.broadcast + (x.port && x.port !== 9 ? ":" + x.port : "") : ""].join(" "));
        const name = String((x && x.name) || "").trim();
        if (!t || !name || out.some(o => o.name === name)) continue;
        out.push(Object.assign({ name }, t));
    }
    return out;
}

function packet(mac) {
    const m = parseMac(mac);
    if (!m) return null;
    const b = m.split(":").map(h => parseInt(h, 16));
    const out = [255, 255, 255, 255, 255, 255];
    for (let i = 0; i < 16; i++) out.push(...b);
    return out;
}
// the bytes as a printf format (octal escapes: no NUL problem, no shell quoting needed)
function printfFormat(bytes) { return bytes.map(x => "\\" + x.toString(8).padStart(3, "0")).join(""); }
function sendArgv(m) {
    const t = m && parseTarget(m.mac + " " + (m.broadcast || DEFAULT_BROADCAST) + ":" + (m.port || 9));
    if (!t) return null;
    return ["sh", "-c", 'printf "$1" | socat -u - "UDP-DATAGRAM:$2:$3,broadcast"', "sh", printfFormat(packet(t.mac)), t.broadcast, String(t.port)];
}

if (typeof module !== "undefined") module.exports = { parseMac, validIp, parseTarget, targetText, cleanList, packet, printfFormat, sendArgv, DEFAULT_BROADCAST };
