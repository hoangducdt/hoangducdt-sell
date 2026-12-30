const UUID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const IP_V4_RE = /^(0|[1-9]\d{0,2})(\.(0|[1-9]\d{0,2})){3}$/;
function ipV4(s) { s = String(s); return IP_V4_RE.test(s) && s.split(".").every(o => Number(o) <= 255); }
function ipV6Groups(s) {
    const halves = String(s).split("::");
    if (halves.length > 2) return null;
    const groups = h => h === "" ? [] : h.split(":");
    const head = groups(halves[0]), tail = halves.length === 2 ? groups(halves[1]) : [];
    const all = head.concat(tail);
    if (!all.length || !all.every(g => /^[0-9a-f]{1,4}$/i.test(g))) return null;
    if (halves.length === 2 ? all.length > 7 : all.length !== 8) return null;
    return head.concat(Array(8 - all.length).fill("0"), tail).map(g => parseInt(g, 16));
}
function ipV6(s) { return ipV6Groups(s) !== null; }
function ipKey(s) { const g = ipV6Groups(s); return g ? g.map(n => n.toString(16)).join(":") : String(s).toLowerCase(); }
const SNI_RE = /^[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/;
function parseDns(text) {
    const list = String(text ?? "").split(/[\s,]+/).filter(x => x);
    if (list.length > 16) return null;
    const out = { v4: [], v6: [] };
    for (const x of list) {
        const hash = x.indexOf("#"), ip = hash < 0 ? x : x.slice(0, hash);
        if (hash >= 0 && !SNI_RE.test(x.slice(hash + 1))) return null;
        if (ipV4(ip)) out.v4.push(x);
        else if (ipV6(ip)) out.v6.push(x);
        else return null;
    }
    return out;
}
function _dnsSettings(dns) {
    const fam = (f, l) => l.length ? [f + ".dns", l.join(","), f + ".ignore-auto-dns", "yes", f + ".dns-priority", "-50"]
                                   : [f + ".dns", "", f + ".ignore-auto-dns", "no", f + ".dns-priority", "0"];
    return fam("ipv4", dns.v4).concat(fam("ipv6", dns.v6));
}
function dnsArgv(uuid, dns) {
    if (!UUID_RE.test(String(uuid || "")) || !dns) return null;
    return ["nmcli", "connection", "modify", "uuid", uuid].concat(_dnsSettings(dns));
}

const DNS_PRESETS = [
    { id: "auto", label: "Tự động (theo mạng)", servers: "" },
    { id: "cloudflare", label: "Cloudflare", servers: "1.1.1.1, 1.0.0.1, 2606:4700:4700::1111, 2606:4700:4700::1001" },
    { id: "google", label: "Google", servers: "8.8.8.8, 8.8.4.4, 2001:4860:4860::8888, 2001:4860:4860::8844" },
    { id: "quad9", label: "Quad9", servers: "9.9.9.9, 149.112.112.112, 2620:fe::fe, 2620:fe::9" },
    { id: "adguard", label: "AdGuard", servers: "94.140.14.14, 94.140.15.15, 2a10:50c0::ad1:ff, 2a10:50c0::ad2:ff" }
];
const DNS_CUSTOM = { id: "custom", label: "Tuỳ chỉnh" };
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
function dnsCurrent(servers, custom) {
    const k = _set(servers);
    const p = DNS_PRESETS.find(x => _set(x.servers) === k);
    if (p) return p.id;
    return custom && _set(custom) === k ? "custom" : "other";
}
const DEV_RE = /^[A-Za-z0-9_.:][A-Za-z0-9_.:-]{0,14}$/;
function dnsApplyArgv(dev, servers) {
    const d = parseDns(servers);
    if (!DEV_RE.test(String(dev || "")) || !d) return null;
    return ["sh", "-c", 'd="$1"; shift; u=$(nmcli -g GENERAL.CON-UUID device show "$d") && [ -n "$u" ] || exit 1; '
            + 'nmcli connection modify uuid "$u" "$@" && nmcli device reapply "$d"', "sh", dev].concat(_dnsSettings(d));
}
function dnsDevShowArgv(dev) {
    if (!DEV_RE.test(String(dev || ""))) return null;
    return ["sh", "-c", 'u=$(nmcli -g GENERAL.CON-UUID device show "$1") && [ -n "$u" ] && nmcli -g ipv4.dns,ipv6.dns connection show uuid "$u"', "sh", dev];
}
function dnsShowArgv(uuid) {
    return UUID_RE.test(String(uuid || "")) ? ["nmcli", "-g", "ipv4.dns,ipv6.dns", "connection", "show", "uuid", uuid] : null;
}
function dnsText(out) {
    return String(out ?? "").split("\n").map(l => l.replace(/\\:/g, ":").trim()).filter(l => l).join(",")
        .split(",").filter(x => x).join(", ");
}
function parseProxy(text) {
    const s = String(text ?? "").trim();
    if (!s) return "";
    const m = /^(?:(https?|socks5?):\/\/)?(\[[0-9A-Fa-f:]+\]|[A-Za-z0-9][A-Za-z0-9.-]{0,252}):(\d{1,5})$/.exec(s);
    if (!m) return null;
    const port = Number(m[3]);
    if (port < 1 || port > 65535) return null;
    const host = m[2].replace(/^\[|\]$/g, "");
    if (m[2].charAt(0) === "[" && !ipV6(host)) return null;
    return { scheme: /^socks/.test(m[1] || "") ? "socks" : "http", host, port };
}
function proxyFor(vpns, map) {
    const m = map || {};
    for (const v of vpns || []) if (v && v.active && typeof m[v.uuid] === "string" && m[v.uuid]) return m[v.uuid];
    return "";
}
const SCHEMA = "org.gnome.system.proxy";
function proxyOnArgvs(p, clear) {
    if (!p) return [];
    const set = (sub, k, v) => ["gsettings", "set", SCHEMA + "." + sub, k, String(v)];
    const subs = p.scheme === "socks" ? ["socks"] : ["http", "https"];
    const out = clear ? ["http", "https", "socks"].filter(x => subs.indexOf(x) < 0).map(x => set(x, "host", "")) : [];
    for (const sub of subs) out.push(set(sub, "host", p.host), set(sub, "port", p.port));
    out.push(["gsettings", "set", SCHEMA, "mode", "manual"]);
    return out;
}
const MODES = ["none", "manual", "auto"];
function proxyOffArgv(prevMode) {
    return ["gsettings", "set", SCHEMA, "mode", MODES.indexOf(prevMode) >= 0 ? prevMode : "none"];
}


const BASE = "base:";
const HOST_RE = /^[A-Za-z0-9*.:_/-]{1,253}$/;
function pacUrl(text) { const s = String(text ?? "").trim(); return /^(https?|file):\/\/\S+$/.test(s) ? s : ""; }
function ignoreList(text) { return String(text ?? "").split(/[\s,]+/).filter(x => x); }
function ignoreOk(text) { return ignoreList(text).every(x => HOST_RE.test(x)); }
const IGNORE_DEFAULT = "localhost, 127.0.0.0/8, ::1";
function baseProxy(cfg) {
    const c = cfg || {};
    if (c.mode === "none") return BASE + JSON.stringify({ mode: "none" });
    if (c.mode === "auto" && pacUrl(c.url)) return BASE + JSON.stringify({ mode: "auto", url: pacUrl(c.url) });
    const ignore = c.ignore === undefined ? IGNORE_DEFAULT : c.ignore;
    if (c.mode === "manual" && parseProxy(c.server) && ignoreOk(ignore)) return BASE + JSON.stringify({ mode: "manual", server: String(c.server).trim(), ignore: ignoreList(ignore) });
    return "";
}
function targetArgvs(target, managed) {
    if (String(target).indexOf(BASE) !== 0) return proxyOnArgvs(parseProxy(target), managed);
    const b = JSON.parse(target.slice(BASE.length));
    const mode = ["gsettings", "set", SCHEMA, "mode", b.mode];
    if (b.mode === "none") return [mode];
    if (b.mode === "auto") return [["gsettings", "set", SCHEMA, "autoconfig-url", b.url], mode];
    const hosts = b.ignore.length ? "[" + b.ignore.map(x => "'" + x + "'").join(", ") + "]" : "@as []";
    return [["gsettings", "set", SCHEMA, "ignore-hosts", hosts]].concat(proxyOnArgvs(parseProxy(b.server), true));
}

if (typeof module !== "undefined") module.exports = { ipKey, parseDns, dnsArgv, DNS_PRESETS, DNS_CUSTOM, dnsServersOf, dnsCurrent, dnsApplyArgv, dnsDevShowArgv, dnsShowArgv, dnsText, parseProxy, proxyFor, proxyOnArgvs, proxyOffArgv, MODES, pacUrl, ignoreOk, IGNORE_DEFAULT, baseProxy, targetArgvs };
