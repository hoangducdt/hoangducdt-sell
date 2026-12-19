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
// the nmcli settings for a profile's own DNS servers; none = back to the ones the network gives
function _dnsSettings(dns) {
    const fam = (f, l) => l.length ? [f + ".dns", l.join(","), f + ".ignore-auto-dns", "yes", f + ".dns-priority", "-50"]
                                   : [f + ".dns", "", f + ".ignore-auto-dns", "no", f + ".dns-priority", "0"];
    return fam("ipv4", dns.v4).concat(fam("ipv6", dns.v6));
}
function dnsArgv(uuid, dns) {
    if (!UUID_RE.test(String(uuid || "")) || !dns) return null;
    return ["nmcli", "connection", "modify", "uuid", uuid].concat(_dnsSettings(dns));
}

// ── 6.101: quick DNS switch for the connection in use (network popup, command palette) ──
const DNS_PRESETS = [
    { id: "auto", label: "Tự động (theo mạng)", servers: "" },
    { id: "cloudflare", label: "Cloudflare", servers: "1.1.1.1, 1.0.0.1, 2606:4700:4700::1111, 2606:4700:4700::1001" },
    { id: "google", label: "Google", servers: "8.8.8.8, 8.8.4.4, 2001:4860:4860::8888, 2001:4860:4860::8844" },
    { id: "quad9", label: "Quad9", servers: "9.9.9.9, 149.112.112.112, 2620:fe::fe, 2620:fe::9" },
    { id: "adguard", label: "AdGuard", servers: "94.140.14.14, 94.140.15.15, 2a10:50c0::ad1:ff, 2a10:50c0::ad2:ff" }
];
const DNS_CUSTOM = { id: "custom", label: "Tuỳ chỉnh" };   // the servers in network.dnsCustom
// the servers a choice sets ("" = automatic); null = nothing valid to set
function dnsServersOf(id, custom) {
    if (id === "custom") {
        const c = String(custom ?? "").trim();
        const d = parseDns(c);
        return d && (d.v4.length || d.v6.length) ? c : null;
    }
    const p = DNS_PRESETS.find(x => x.id === id);
    return p ? p.servers : null;
}
function _set(text) { return (String(text ?? "").split(/[\s,]+/).filter(x => x).map(x => x.toLowerCase()).sort()).join(","); }
// which choice the connection's servers are: a preset id, "custom", or "other"
function dnsCurrent(servers, custom) {
    const k = _set(servers);
    const p = DNS_PRESETS.find(x => _set(x.servers) === k);
    if (p) return p.id;
    return custom && _set(custom) === k ? "custom" : "other";
}
const DEV_RE = /^[A-Za-z0-9_.:][A-Za-z0-9_.:-]{0,14}$/;
// set on the device's active profile, then apply it without reconnecting (nmcli device reapply)
function dnsApplyArgv(dev, servers) {
    const d = parseDns(servers);
    if (!DEV_RE.test(String(dev || "")) || !d) return null;
    return ["sh", "-c", 'd="$1"; shift; u=$(nmcli -g GENERAL.CON-UUID device show "$d") && [ -n "$u" ] || exit 1; '
            + 'nmcli connection modify uuid "$u" "$@" && nmcli device reapply "$d"', "sh", dev].concat(_dnsSettings(d));
}
// the DNS servers the device's active profile sets (dnsText reads the answer)
function dnsDevShowArgv(dev) {
    if (!DEV_RE.test(String(dev || ""))) return null;
    return ["sh", "-c", 'u=$(nmcli -g GENERAL.CON-UUID device show "$1") && [ -n "$u" ] && nmcli -g ipv4.dns,ipv6.dns connection show uuid "$u"', "sh", dev];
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

if (typeof module !== "undefined") module.exports = { parseDns, dnsArgv, DNS_PRESETS, DNS_CUSTOM, dnsServersOf, dnsCurrent, dnsApplyArgv, dnsDevShowArgv, dnsShowArgv, dnsText, parseProxy, proxyFor, proxyOnArgvs, proxyOffArgv, MODES };
