const PATH = "/etc/NetworkManager/conf.d/zz-hoangducdt-dns.conf";
const HELPER = "/usr/lib/hoangducdt/nm-dns";
const PRESETS = {
    cloudflare: { v4: ["1.1.1.1", "1.0.0.1"], v6: ["2606:4700:4700::1111", "2606:4700:4700::1001"], name: "cloudflare-dns.com" },
    google: { v4: ["8.8.8.8", "8.8.4.4"], v6: ["2001:4860:4860::8888", "2001:4860:4860::8844"], name: "dns.google" },
    quad9: { v4: ["9.9.9.9", "149.112.112.112"], v6: ["2620:fe::fe", "2620:fe::9"], name: "dns.quad9.net" },
    adguard: { v4: ["94.140.14.14", "94.140.15.15"], v6: ["2a10:50c0::ad1:ff", "2a10:50c0::ad2:ff"], name: "dns.adguard-dns.com" }
};

function _ip(s) { const h = String(s).indexOf("#"); return (h < 0 ? String(s) : String(s).slice(0, h)).toLowerCase(); }
function _v6(s) { return _ip(s).indexOf(":") >= 0; }
function _fromUri(u) {
    let s = String(u).trim().replace(/^dns\+(tls|udp):\/\//, "");
    const h = s.indexOf("#"), name = h < 0 ? "" : s.slice(h + 1);
    let ip = h < 0 ? s : s.slice(0, h);
    const m = /^\[([^\]]+)\](?::\d+)?$/.exec(ip);
    if (m) ip = m[1];
    else if (ip.indexOf(":") < 0) ip = ip.replace(/:\d+$/, "");
    return name ? ip + "#" + name : ip;
}

function parse(text) {
    const t = String(text ?? "");
    if (!t.trim()) return { servers: [], dot: null, ours: true, exists: false };
    const line = /^\s*servers\s*=(.*)$/m.exec(t);
    const dot = /^\s*connection\.dns-over-tls\s*=\s*([012])\s*$/m.exec(t);
    return {
        servers: line ? line[1].split(",").map(x => x.trim()).filter(x => x).map(_fromUri) : [],
        dot: dot ? Number(dot[1]) : null,
        ours: /^# hoangducdt/.test(t),
        exists: true
    };
}

function _set(list) { return list.map(_ip).sort().join(","); }
function _list(text) { return String(text ?? "").split(/[\s,]+/).filter(x => x); }
function choice(servers, custom) {
    const s = servers || [];
    if (!s.length) return "auto";
    const c = _list(custom);
    if (c.length && _set(c) === _set(s)) return "custom";
    for (const id of Object.keys(PRESETS)) if (_ip(s[0]) === PRESETS[id].v4[0]) return id;
    return "other";
}

const NAME_RE = /^[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/;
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
function _valid(s) {
    const h = s.indexOf("#"), ip = h < 0 ? s : s.slice(0, h);
    return (ipV4(ip) || ipV6(ip)) && (h < 0 || NAME_RE.test(s.slice(h + 1)));
}
function next(id, now, custom) {
    if (id === "auto") return [];
    let lead;
    if (id === "custom") {
        lead = _list(custom);
        if (!lead.length || lead.length > 32 || !lead.every(_valid)) return null;
        return lead.filter(x => !_v6(x)).concat(lead.filter(_v6));
    }
    const p = PRESETS[id];
    if (!p) return null;
    lead = p.v4.concat(p.v6).map(ip => ip + "#" + p.name);
    const keep = PRESETS[choice(now, "")] ? (now || []).filter(x => lead.every(l => _ip(l) !== _ip(x))) : [];
    const all = lead.concat(keep);
    return all.filter(x => !_v6(x)).concat(all.filter(_v6)).slice(0, 32);
}

function _providerOf(server) {
    const ip = _ip(server);
    for (const id of Object.keys(PRESETS)) if (PRESETS[id].v4.concat(PRESETS[id].v6).indexOf(ip) >= 0) return id;
    return "";
}
function _withNames(id) { const p = PRESETS[id]; return p.v4.concat(p.v6).map(ip => ip + "#" + p.name); }
function fallbacks(servers) {
    const s = servers || [], lead = choice(s, "");
    if (!PRESETS[lead]) return [];
    const out = [];
    for (const x of s) { const id = _providerOf(x); if (id && id !== lead && out.indexOf(id) < 0) out.push(id); }
    return out;
}
function withFallbacks(servers, ids) {
    const s = servers || [], lead = choice(s, "");
    if (!PRESETS[lead] || !Array.isArray(ids) || !ids.every(id => PRESETS[id])) return null;
    let all = _withNames(lead);
    for (const id of ids) if (id !== lead && all.every(x => _providerOf(x) !== id)) all = all.concat(_withNames(id));
    all = all.concat(s.filter(x => !_providerOf(x)));
    return all.filter(x => !_v6(x)).concat(all.filter(_v6)).slice(0, 32);
}

function describe(servers) {
    const s = servers || [], lead = choice(s, "");
    if (!PRESETS[lead] || s.some(x => !_providerOf(x))) return null;
    return { lead: lead, fallbacks: fallbacks(s) };
}

function resolved(text) {
    const t = String(text ?? "");
    const g = /^Global\n([\s\S]*?)(?:\n\s*\n|\n(?=Link )|$)/.exec(t);
    if (!g) return null;
    const lines = g[1].split("\n");
    let servers = [], dot = null, key = "";
    for (const l of lines) {
        const m = /^\s*([A-Za-z][A-Za-z .]*?):\s*(.*)$/.exec(l);
        if (m) key = m[1];
        const val = m ? m[2] : l.trim();
        if (key === "DNS Servers") servers = servers.concat(val.split(/\s+/).filter(x => x));
        if (key === "Protocols") {
            if (/(^|\s)\+DNSOverTLS(\s|$)/.test(val)) dot = 2;
            else if (/(^|\s)DNSOverTLS=opportunistic(\s|$)/.test(val)) dot = 1;
            else if (/(^|\s)-DNSOverTLS(\s|$)/.test(val)) dot = 0;
        }
    }
    return { servers: servers, dot: dot };
}
function notApplied(file, r) {
    if (!r || !file || !file.exists || !file.servers.length) return false;
    const want = _ip(file.servers[0]);
    return !r.servers.some(x => _ip(x) === want);
}

function dotOptions(servers, dot) {
    const s = servers || [], d = describe(s);
    const o = { DNS_PROVIDER: "auto", DNS_FALLBACK: "", DNS_IPV4: "", DNS_IPV6: "", DNS_OVER_TLS: ["no", "opportunistic", "yes"][dot] || "no" };
    if (!s.length) return o;
    if (d) { o.DNS_PROVIDER = d.lead; o.DNS_FALLBACK = d.fallbacks.join(","); return o; }
    o.DNS_PROVIDER = "custom";
    o.DNS_IPV4 = s.filter(x => !_v6(x)).join(",");
    o.DNS_IPV6 = s.filter(_v6).join(",");
    return o;
}

function argv(servers, dot) {
    if (!servers || !servers.length) return ["pkexec", HELPER, "clear"];
    const mode = dot === 0 || dot === 1 || dot === 2 ? dot : servers.some(s => s.indexOf("#") >= 0) ? 1 : 0;
    return ["pkexec", HELPER, "set", servers.join(","), String(mode)];
}

if (typeof module !== "undefined") module.exports = { ipKey, PATH, HELPER, PRESETS, parse, choice, next, fallbacks, withFallbacks, describe, argv, resolved, notApplied, dotOptions };
