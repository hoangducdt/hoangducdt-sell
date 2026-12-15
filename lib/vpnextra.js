// 6.27.1: per VPN profile extras — its own DNS servers (stored in the NetworkManager profile, set with
// nmcli by uuid: NetworkManager's own polkit rules decide, nothing is run as root by the shell) and a
// system proxy (GNOME proxy settings, gsettings, per user) applied while that profile is up and put
// back to the mode it had before when it goes down. Proxies: config network.vpnProxy { uuid: "…" }.

const UUID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const V4_RE = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
function isV6(s) {
    if (!/^[0-9A-Fa-f:]{2,39}$/.test(s) || (s.match(/::/g) || []).length > 1) return false;
    const parts = s.split(":");
    return s.indexOf("::") >= 0 ? parts.length <= 8 : parts.length === 8;
}
// "1.1.1.1, 2606:…" → { v4, v6 } (at most 16 servers); NetworkManager's "IP#server-name" (DNS over
// TLS) is kept as it is; anything odd → null
const SNI_RE = /^[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/;
function parseDns(text) {
    const list = String(text ?? "").split(/[\s,]+/).filter(x => x);
    if (list.length > 16) return null;
    const out = { v4: [], v6: [] };
    for (const x of list) {
        const hash = x.indexOf("#"), ip = hash < 0 ? x : x.slice(0, hash);
        if (hash >= 0 && !SNI_RE.test(x.slice(hash + 1))) return null;
        if (V4_RE.test(ip)) out.v4.push(x);
        else if (isV6(ip)) out.v6.push(x);
        else return null;
    }
    return out;
}
function dnsArgv(uuid, dns) {
    if (!UUID_RE.test(String(uuid || "")) || !dns) return null;
    const fam = (f, l) => l.length ? [f + ".dns", l.join(","), f + ".ignore-auto-dns", "yes", f + ".dns-priority", "-50"]
                                   : [f + ".dns", "", f + ".ignore-auto-dns", "no", f + ".dns-priority", "0"];
    return ["nmcli", "connection", "modify", "uuid", uuid].concat(fam("ipv4", dns.v4), fam("ipv6", dns.v6));
}
// the DNS servers a profile has now (nmcli -g, one line per family)
function dnsShowArgv(uuid) {
    return UUID_RE.test(String(uuid || "")) ? ["nmcli", "-g", "ipv4.dns,ipv6.dns", "connection", "show", "uuid", uuid] : null;
}
function dnsText(out) {
    return String(out ?? "").split("\n").map(l => l.replace(/\\:/g, ":").trim()).filter(l => l).join(",")
        .split(",").filter(x => x).join(", ");
}
// "[http://|socks5://]host:port" → { scheme: "http" | "socks", host, port }; "" → ""; junk → null
function parseProxy(text) {
    const s = String(text ?? "").trim();
    if (!s) return "";
    const m = /^(?:(https?|socks5?):\/\/)?(\[[0-9A-Fa-f:]+\]|[A-Za-z0-9][A-Za-z0-9.-]{0,252}):(\d{1,5})$/.exec(s);
    if (!m) return null;
    const port = Number(m[3]);
    if (port < 1 || port > 65535) return null;
    const host = m[2].replace(/^\[|\]$/g, "");
    if (m[2].charAt(0) === "[" && !isV6(host)) return null;
    return { scheme: /^socks/.test(m[1] || "") ? "socks" : "http", host, port };
}
function proxyFor(vpns, map) {
    const m = map || {};
    for (const v of vpns || []) if (v && v.active && typeof m[v.uuid] === "string" && m[v.uuid]) return m[v.uuid];
    return "";
}
const SCHEMA = "org.gnome.system.proxy";
function proxyOnArgvs(p) {
    if (!p) return [];
    const set = (sub, k, v) => ["gsettings", "set", SCHEMA + "." + sub, k, String(v)];
    const subs = p.scheme === "socks" ? ["socks"] : ["http", "https"];
    const out = [];
    for (const sub of subs) out.push(set(sub, "host", p.host), set(sub, "port", p.port));
    out.push(["gsettings", "set", SCHEMA, "mode", "manual"]);
    return out;
}
const MODES = ["none", "manual", "auto"];
function proxyOffArgv(prevMode) {
    return ["gsettings", "set", SCHEMA, "mode", MODES.indexOf(prevMode) >= 0 ? prevMode : "none"];
}

if (typeof module !== "undefined") module.exports = { parseDns, dnsArgv, dnsShowArgv, dnsText, parseProxy, proxyFor, proxyOnArgvs, proxyOffArgv, MODES };
