// NetworkManager's global DNS — one DNS for every connection (wired, every Wi-Fi network, new ones):
// /etc/NetworkManager/conf.d/zz-hoangducdt-dns.conf, written by the root helper nm-dns (scripts/nm-dns.sh,
// pkexec) for the DNS switch (network popup, Settings → Network, command palette; services/VpnExtra.qml)
// and by the system installer (hoangducdt-dot, Wired network). Once it is there it overrides every
// connection's own DNS, so the switch changes it instead of the profile in use.
// Plain functions (no .pragma): also loaded by node for the tests.

const PATH = "/etc/NetworkManager/conf.d/zz-hoangducdt-dns.conf";
const HELPER = "/usr/lib/hoangducdt/nm-dns";
// the presets of lib/vpnextra.js DNS_PRESETS, with their DNS-over-TLS names
const PRESETS = {
    cloudflare: { v4: ["1.1.1.1", "1.0.0.1"], v6: ["2606:4700:4700::1111", "2606:4700:4700::1001"], name: "cloudflare-dns.com" },
    google: { v4: ["8.8.8.8", "8.8.4.4"], v6: ["2001:4860:4860::8888", "2001:4860:4860::8844"], name: "dns.google" },
    quad9: { v4: ["9.9.9.9", "149.112.112.112"], v6: ["2620:fe::fe", "2620:fe::9"], name: "dns.quad9.net" },
    adguard: { v4: ["94.140.14.14", "94.140.15.15"], v6: ["2a10:50c0::ad1:ff", "2a10:50c0::ad2:ff"], name: "dns.adguard-dns.com" }
};

function _ip(s) { const h = String(s).indexOf("#"); return (h < 0 ? String(s) : String(s).slice(0, h)).toLowerCase(); }
function _v6(s) { return _ip(s).indexOf(":") >= 0; }
// a URI of the global section → NetworkManager's connection form ("IP#name" / "IP")
function _fromUri(u) {
    let s = String(u).trim().replace(/^dns\+(tls|udp):\/\//, "");
    const h = s.indexOf("#"), name = h < 0 ? "" : s.slice(h + 1);
    let ip = h < 0 ? s : s.slice(0, h);
    const m = /^\[([^\]]+)\](?::\d+)?$/.exec(ip);
    if (m) ip = m[1];
    else if (ip.indexOf(":") < 0) ip = ip.replace(/:\d+$/, "");
    return name ? ip + "#" + name : ip;
}

// the file's text → { exists, ours, servers: ["IP#name" | "IP"], dot: 0 | 1 | 2 | null }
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

// which choice the servers are: the preset whose first IPv4 server leads (the installer puts backups
// after it), "custom" when they are the custom servers, "auto" when none, else "other"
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

// the servers after picking a choice: a preset's (with its DoT names) first, then — when a preset led
// before — the other servers that were there (the installer's backups); custom: the typed servers
// (null when none valid); auto: [] (the file goes). IPv4 first, then IPv6.
const V4_RE = /^(\d{1,3}\.){3}\d{1,3}$/;
const V6_RE = /^[0-9a-f]{0,4}(:[0-9a-f]{0,4}){2,7}$/i;
const NAME_RE = /^[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/;
function _valid(s) {
    const h = s.indexOf("#"), ip = h < 0 ? s : s.slice(0, h);
    return (V4_RE.test(ip) || V6_RE.test(ip)) && (h < 0 || NAME_RE.test(s.slice(h + 1)));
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

// the provider a server belongs to ("" = none)
function _providerOf(server) {
    const ip = _ip(server);
    for (const id of Object.keys(PRESETS)) if (PRESETS[id].v4.concat(PRESETS[id].v6).indexOf(ip) >= 0) return id;
    return "";
}
function _withNames(id) { const p = PRESETS[id]; return p.v4.concat(p.v6).map(ip => ip + "#" + p.name); }
// the backup providers (the installer's DNS_FALLBACK): those after the main one, in the order their first
// server comes; [] when no provider leads
function fallbacks(servers) {
    const s = servers || [], lead = choice(s, "");
    if (!PRESETS[lead]) return [];
    const out = [];
    for (const x of s) { const id = _providerOf(x); if (id && id !== lead && out.indexOf(id) < 0) out.push(id); }
    return out;
}
// the servers with these backups: the main provider's, then each backup's in the order given (with their
// DoT names), then the servers of no provider that were there; v4 then v6. null: no provider leads, or an
// unknown id
function withFallbacks(servers, ids) {
    const s = servers || [], lead = choice(s, "");
    if (!PRESETS[lead] || !Array.isArray(ids) || !ids.every(id => PRESETS[id])) return null;
    let all = _withNames(lead);
    for (const id of ids) if (id !== lead && all.every(x => _providerOf(x) !== id)) all = all.concat(_withNames(id));
    all = all.concat(s.filter(x => !_providerOf(x)));
    return all.filter(x => !_v6(x)).concat(all.filter(_v6)).slice(0, 32);
}

// the servers as providers, to show by name: { lead, fallbacks } — null when none leads or a server is of
// no provider (then the servers themselves are shown)
function describe(servers) {
    const s = servers || [], lead = choice(s, "");
    if (!PRESETS[lead] || s.some(x => !_providerOf(x))) return null;
    return { lead: lead, fallbacks: fallbacks(s) };
}

// what systemd-resolved really uses (audit 11 R4#1): `resolvectl status`'s Global section →
// { servers: ["IP#name" | "IP"], dot: 0 | 1 | 2 | null }; null when the text has no Global section
// (resolved not running / not used). Only "DNS Servers:" counts, not the built-in fallback list.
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
// the file has servers that resolved does not use (its Global DNS lacks the first one) — the choice was
// written but is not in effect; false when resolved is not in use (r null)
function notApplied(file, r) {
    if (!r || !file || !file.exists || !file.servers.length) return false;
    const want = _ip(file.servers[0]);
    return !r.servers.some(x => _ip(x) === want);
}

// the system installer's options for these servers (hoangducdt-dot, Wired network: DNS_PROVIDER…), saved
// in its options.env after a change here — its --repair / --resume applied the older pick again (audit 11
// R1#11): the providers by name when every server is one of theirs, else custom with the servers; none →
// auto. dot: 0 | 1 | 2 → no | opportunistic | yes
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

// the root helper's command: set <servers> <DoT mode> — the mode kept, else opportunistic when the
// servers have DoT names; none → clear
function argv(servers, dot) {
    if (!servers || !servers.length) return ["pkexec", HELPER, "clear"];
    const mode = dot === 0 || dot === 1 || dot === 2 ? dot : servers.some(s => s.indexOf("#") >= 0) ? 1 : 0;
    return ["pkexec", HELPER, "set", servers.join(","), String(mode)];
}

if (typeof module !== "undefined") module.exports = { PATH, HELPER, PRESETS, parse, choice, next, fallbacks, withFallbacks, describe, argv, resolved, notApplied, dotOptions };
