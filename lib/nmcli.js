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

const _Rv = (typeof require !== "undefined") ? require("./reveal.js").reveal : null;
function ssidShown(ssid, reveal) { return (reveal || _Rv)(ssid); }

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

function withActive(networks, devices, saved) {
    const inUse = (devices || []).filter(d => d.type === "wifi" && d.connected && d.conn)
        .map(d => ((saved || []).find(p => p.id === d.conn) || { ssid: d.conn }).ssid);
    return (networks || []).map(n => Object.assign({}, n, { active: inUse.indexOf(n.ssid) >= 0 }))
        .sort((a, b) => (b.active - a.active) || (b.signal - a.signal));
}

const OTHER_TYPES = ["gsm", "cdma", "wwan", "wireguard", "tun", "vpn", "ip-tunnel", "ppp"];
function parseDevices(text) {
    const out = [];
    for (const line of String(text || "").split("\n")) {
        if (!line.trim()) continue;
        const [dev, type, state, conn] = splitTerse(line);
        const connected = /^connected\b/.test(state || "");
        if (type === "ethernet" || type === "wifi") out.push({ dev, type, connected, conn: conn || "" });
        else if (OTHER_TYPES.indexOf(type) >= 0) out.push({ dev, type: "other", via: type, connected, conn: conn || "" });
    }
    return out;
}

function _best(up, routeText) {
    let best = null, bestMetric = Infinity;
    for (const l of String(routeText || "").split("\n")) {
        const dev = /\bdev (\S+)/.exec(l), m = /\bmetric (\d+)/.exec(l);
        if (!dev) continue;
        const metric = m ? parseInt(m[1], 10) : 0;
        const d = up.find(x => x.dev === dev[1]);
        if (d && metric < bestMetric) { best = d; bestMetric = metric; }
    }
    return best;
}
function primaryDevice(devices, routeText) {
    const up = (devices || []).filter(d => d.connected);
    const local = up.filter(d => d.type !== "other");
    if (local.length) return _best(local, routeText) || local.find(d => d.type === "ethernet") || local[0];
    return _best(up, routeText) || up[0] || null;
}

function wifiDisconnectArgv(devices) {
    const l = (devices || []).filter(d => d.type === "wifi" && d.connected).map(d => d.dev);
    return l.length ? ["nmcli", "device", "disconnect"].concat(l) : null;
}

function parseSavedWifi(text) {
    const out = [];
    let cur = null;
    for (const line of String(text || "").split("\n")) {
        const i = line.indexOf(":");
        if (i < 0) { cur = null; continue; }
        const k = line.slice(0, i), v = line.slice(i + 1).replace(/\\(.)/g, "$1");
        if (k === "connection.id") { cur = { id: v, uuid: "", ssid: "" }; out.push(cur); }
        else if (cur && k === "connection.uuid") cur.uuid = v;
        else if (cur && k === "802-11-wireless.ssid") cur.ssid = v;
    }
    return out.filter(p => p.uuid && p.ssid);
}
function savedUuid(saved, ssid) {
    const p = (saved || []).find(s => s.ssid === ssid);
    return p ? p.uuid : "";
}

const VPN_TYPES = ["vpn", "wireguard"];
function parseVpns(text) {
    const out = [];
    for (const line of String(text || "").split("\n")) {
        if (!line.trim()) continue;
        const [name, uuid, type, active] = splitTerse(line);
        if (uuid && VPN_TYPES.indexOf(type) >= 0) out.push({ name, uuid, type, active: active === "yes" });
    }
    return out;
}
function vpnToggle(vpns, preferred) {
    const list = vpns || [];
    const up = list.filter(v => v.active);
    if (up.length) return up.map(v => vpnDownArgv(v.uuid)).filter(a => a);
    const pick = list.find(v => v.uuid === preferred) || list[0];
    const argv = pick ? vpnUpArgv(pick.uuid) : null;
    return argv ? [argv] : [];
}

const UUID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
function vpnUpArgv(uuid) { return UUID_RE.test(String(uuid || "")) ? ["nmcli", "-w", "30", "connection", "up", "uuid", uuid] : null; }
function vpnDownArgv(uuid) { return UUID_RE.test(String(uuid || "")) ? ["nmcli", "connection", "down", "uuid", uuid] : null; }
function vpnDeleteArgv(uuid) { return UUID_RE.test(String(uuid || "")) ? ["nmcli", "connection", "delete", "uuid", uuid] : null; }
function vpnKind(file) {
    const f = String(file || "");
    if (f.charAt(0) !== "/") return "";
    return /\.conf$/i.test(f) ? "wireguard" : /\.ovpn$/i.test(f) ? "openvpn" : "";
}
function wgName(file) {
    const base = String(file || "").split("/").pop().replace(/\.conf$/i, "");
    return base.replace(/[^A-Za-z0-9_=+.-]/g, "_").replace(/^[.-]+/, "").slice(0, 15) || "wg0";
}
function vpnImportArgv(file) {
    const kind = vpnKind(file);
    if (!kind) return null;
    if (kind === "openvpn") return ["nmcli", "connection", "import", "type", "openvpn", "file", file];
    return ["sh", "-c", 't=$(mktemp -d) || exit 1; cp -- "$1" "$t/$2.conf" && nmcli connection import type wireguard file "$t/$2.conf"; rc=$?; rm -rf -- "$t"; exit $rc',
            "sh", file, wgName(file)];
}

function portalNotice(prev, cur) {
    return cur === "portal" && prev !== "portal";
}
function checkUri(text) {
    const m = /^s "(.*)"\s*$/.exec(String(text || "").trim());
    return m && /^https?:\/\//.test(m[1]) ? m[1] : "";
}

function wifiSecretArgv(uuid) {
    return ["nmcli", "-s", "-g", "802-11-wireless-security.key-mgmt,802-11-wireless-security.psk,802-11-wireless-security.wep-key0",
            "connection", "show", "uuid", uuid];
}
function parseWifiSecret(text) {
    const l = String(text || "").split("\n");
    const un = s => String(s || "").replace(/\\(.)/g, "$1");
    return { security: un(l[0]).trim(), password: un(l[1]) || un(l[2]) };
}
function hiddenArgv(ssid, password) {
    const n = String(ssid ?? "");
    const bytes = encodeURIComponent(n).replace(/%[0-9A-F]{2}/g, "x").length;
    if (!n.trim() || bytes > 32 || n[0] === "-" || (password && (password.length < 8 || password.length > 64))) return null;
    return ["nmcli", "-w", "30"].concat(password ? ["--ask"] : [], ["device", "wifi", "connect", n, "hidden", "yes"]);
}
function wifiQr(ssid, security, password) {
    if (!ssid) return "";
    const esc = s => String(s).replace(/[\\;,:"]/g, "\\$&");
    if (!security || security === "owe") return "WIFI:T:nopass;S:" + esc(ssid) + ";;";
    const t = security === "none" ? "WEP" : (security === "wpa-psk" || security === "sae") ? "WPA" : "";
    return t ? "WIFI:T:" + t + ";S:" + esc(ssid) + ";P:" + esc(password || "") + ";;" : "";
}

function detailsArgv(dev) {
    return ["nmcli", "-t", "-f", "GENERAL.HWADDR,IP4.ADDRESS,IP4.GATEWAY,IP4.DNS,IP6.ADDRESS", "device", "show", dev];
}
function netmask(prefix) {
    const p = Math.max(0, Math.min(32, Number(prefix) || 0));
    const out = [];
    for (let i = 0; i < 4; i++) { const b = Math.max(0, Math.min(8, p - i * 8)); out.push(256 - Math.pow(2, 8 - b)); }
    return out.join(".");
}
function parseDetails(text) {
    const d = { mac: "", ip: "", netmask: "", gateway: "", dns: [], ip6: "" };
    for (const line of String(text || "").split("\n")) {
        const at = line.indexOf(":");
        if (at < 0) continue;
        const key = line.slice(0, at).replace(/\[\d+\]$/, ""), v = line.slice(at + 1).replace(/\\(.)/g, "$1").trim();
        if (!v || v === "--") continue;
        if (key === "GENERAL.HWADDR") d.mac = v;
        else if (key === "IP4.ADDRESS" && !d.ip) { const [ip, pre] = v.split("/"); d.ip = ip; d.netmask = pre ? netmask(pre) : ""; }
        else if (key === "IP4.GATEWAY") d.gateway = v;
        else if (key === "IP4.DNS") d.dns.push(v);
        else if (key === "IP6.ADDRESS" && !d.ip6) d.ip6 = v;
    }
    return d;
}
const AP_ARGV = ["nmcli", "-t", "-f", "IN-USE,BSSID,FREQ,SIGNAL,RATE", "device", "wifi", "list", "--rescan", "no"];
function activeAp(text) {
    for (const line of String(text || "").split("\n")) {
        const f = splitTerse(line);
        if (f[0] !== "*") continue;
        const mhz = parseInt(f[2]) || 0;
        return { bssid: f[1] || "", freq: f[2] || "", band: mhz >= 5925 ? "6 GHz" : mhz >= 4900 ? "5 GHz" : mhz ? "2.4 GHz" : "",
                 signal: parseInt(f[3]) || 0, rate: f[4] || "" };
    }
    return null;
}

function meteredOf(out) {
    const m = /\bu\s+(\d+)/.exec(String(out || ""));
    return !!m && (m[1] === "1" || m[1] === "3");
}
if (typeof module !== "undefined") module.exports = { ssidShown, meteredOf, vpnUpArgv, vpnDownArgv, vpnDeleteArgv, vpnKind, wgName, vpnImportArgv, detailsArgv, netmask, parseDetails, AP_ARGV, activeAp, wifiSecretArgv, parseWifiSecret, hiddenArgv, wifiQr, portalNotice, checkUri, parseVpns, vpnToggle, parseSavedWifi, savedUuid, wifiDisconnectArgv, splitTerse, parseWifiList, withActive, parseDevices, primaryDevice };
