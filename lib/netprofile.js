// 6.156: the IP settings of a NetworkManager profile (Settings → Network → "Kết nối đang dùng"): every
// wired profile and the Wi-Fi in use — IPv4 / IPv6 method, addresses, gateway, DNS, route metric, MTU,
// connect automatically. Read with `nmcli -t -f FIELDS connection show <uuid>…`, written with one
// `nmcli connection modify uuid <uuid> …` (only what changed), then the profile brought up again when it
// is in use (NetworkManager takes a changed profile at its next start). services/NetProfiles.qml.

const FIELDS = ["connection.id", "connection.uuid", "connection.type", "connection.interface-name", "connection.autoconnect",
    "ipv4.method", "ipv4.addresses", "ipv4.gateway", "ipv4.dns", "ipv4.ignore-auto-dns", "ipv4.route-metric",
    "ipv6.method", "ipv6.addresses", "ipv6.gateway", "ipv6.dns", "ipv6.ignore-auto-dns", "ipv6.route-metric",
    "802-3-ethernet.mtu", "802-11-wireless.mtu", "GENERAL.STATE", "GENERAL.DEVICES"];
const TYPES = { "802-3-ethernet": "ethernet", "802-11-wireless": "wifi" };

// every wired profile (one with a wrong address may never come up: still editable) and the Wi-Fi in use
// (saved Wi-Fi networks not in use: their own list in the Wi-Fi section)
const LIST_ARGV = ["sh", "-c",
    'u=$(nmcli -t -f UUID,TYPE,ACTIVE connection show | awk -F: \'$2 == "802-3-ethernet" || ($2 == "802-11-wireless" && $3 == "yes") { print $1 }\'); '
    + '[ -z "$u" ] || nmcli -t -f ' + FIELDS.join(",") + ' connection show $u'];

const UUID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const V4_RE = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const SNI_RE = /^[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/;
function isV4(s) { return V4_RE.test(String(s)); }
function isV6(s) {
    s = String(s);
    if (!/^[0-9A-Fa-f:]{2,39}$/.test(s) || (s.match(/::/g) || []).length > 1) return false;
    const parts = s.split(":");
    return s.indexOf("::") >= 0 ? parts.length <= 8 : parts.length === 8;
}
function isIp(s, fam) { return fam === 6 ? isV6(s) : isV4(s); }
function list(text) { return String(text ?? "").split(/[\s,]+/).filter(x => x && x !== "--"); }

function _fam(raw, fam) {
    const g = k => raw[(fam === 6 ? "ipv6." : "ipv4.") + k] ?? "";
    const metric = parseInt(g("route-metric"), 10);
    return { method: g("method") || "auto", addresses: list(g("addresses")).join(", "), gateway: g("gateway") === "--" ? "" : g("gateway"),
             dns: list(g("dns")).join(", "), ignoreAutoDns: g("ignore-auto-dns") === "yes", metric: isNaN(metric) || metric < 0 ? "" : String(metric) };
}
// the blocks of `connection show <uuid>…` (KEY:value lines, a blank line between profiles) → profiles
function parse(text) {
    const raws = [];
    let cur = null;
    for (const line of String(text || "").split("\n")) {
        const i = line.indexOf(":");
        if (i < 0) { cur = null; continue; }
        const k = line.slice(0, i), v = line.slice(i + 1).replace(/\\(.)/g, "$1").trim();
        if (k === "connection.id") { cur = {}; raws.push(cur); }
        if (cur) cur[k] = v;
    }
    const out = [];
    for (const r of raws) {
        const type = TYPES[r["connection.type"]];
        if (!type || !UUID_RE.test(r["connection.uuid"] || "")) continue;
        const mtu = parseInt(r[r["connection.type"] + ".mtu"], 10), state = r["GENERAL.STATE"] || "";
        const iface = r["connection.interface-name"] || "";
        out.push({ id: r["connection.id"], uuid: r["connection.uuid"], type, iface: iface === "--" ? "" : iface,
                   device: (r["GENERAL.DEVICES"] || "").split(",")[0], active: /^activat/.test(state), state,
                   autoconnect: r["connection.autoconnect"] !== "no", mtu: mtu > 0 ? String(mtu) : "",
                   v4: _fam(r, 4), v6: _fam(r, 6) });
    }
    // in use first, then wired before Wi-Fi, then by name
    return out.sort((a, b) => (b.active - a.active) || (a.type === b.type ? 0 : a.type === "ethernet" ? -1 : 1) || String(a.id).localeCompare(String(b.id)));
}

// the methods offered (a profile's own odd one — shared, ignore, dhcp… — is kept and offered too)
const METHODS = {
    4: [{ value: "auto", label: "Tự động (DHCP)" }, { value: "manual", label: "Thủ công" }, { value: "disabled", label: "Tắt" }],
    6: [{ value: "auto", label: "Tự động" }, { value: "manual", label: "Thủ công" }, { value: "disabled", label: "Tắt" }]
};
function methods(fam, current) {
    const l = METHODS[fam].slice();
    if (current && !l.some(m => m.value === current)) l.push({ value: current, label: current });
    return l;
}

function _toInt(s) { const n = Number(s); return /^\d+$/.test(String(s)) ? n : NaN; }
function _v4num(ip) { return ip.split(".").reduce((n, b) => n * 256 + Number(b), 0); }
// the address the gateway must share a network with (IPv4): "192.0.2.10/24" and "192.0.2.1" → true
function sameSubnet(cidr, gw) {
    const [ip, p] = String(cidr).split("/"), pre = Number(p);
    if (!isV4(ip) || !isV4(gw) || !(pre >= 0 && pre <= 32)) return false;
    const size = Math.pow(2, 32 - pre);
    return Math.floor(_v4num(ip) / size) === Math.floor(_v4num(gw) / size);
}
// one family's fields → "" or the first problem: addresses | gateway | subnet | dns | metric
function checkFam(f, fam) {
    const max = fam === 6 ? 128 : 32;
    const addrs = list(f.addresses);
    if (f.method === "manual" && !addrs.length) return "addresses";
    for (const a of addrs) {
        const [ip, p, extra] = a.split("/"), pre = _toInt(p);
        if (extra !== undefined || !isIp(ip, fam) || !(pre >= 1 && pre <= max)) return "addresses";
    }
    const gw = String(f.gateway || "").trim();
    if (gw) {
        if (!isIp(gw, fam)) return "gateway";
        if (fam === 4 && f.method === "manual" && !addrs.some(a => sameSubnet(a, gw))) return "subnet";
    }
    const dns = list(f.dns);
    if (dns.length > 16) return "dns";
    for (const d of dns) {
        const h = d.indexOf("#"), ip = h < 0 ? d : d.slice(0, h);
        if (!isIp(ip, fam) || (h >= 0 && !SNI_RE.test(d.slice(h + 1)))) return "dns";
    }
    const m = String(f.metric ?? "").trim();
    if (m && !(_toInt(m) <= 4294967295)) return "metric";
    return "";
}
// the whole form → { field: problem } ({} = fine); keys v4 / v6 / mtu
function check(form) {
    const out = {};
    const e4 = checkFam(form.v4, 4), e6 = checkFam(form.v6, 6);
    if (e4) out.v4 = e4;
    if (e6) out.v6 = e6;
    const mtu = String(form.mtu ?? "").trim();
    if (mtu && !(_toInt(mtu) >= 68 && _toInt(mtu) <= 65535)) out.mtu = "mtu";
    return out;
}

function _famArgs(pfx, a, b, fam) {
    const out = [];
    const put = (k, v) => out.push(pfx + k, v);
    const addrs = list(b.addresses).join(","), dns = list(b.dns).join(","), gw = String(b.gateway || "").trim();
    const manual = b.method === "manual", wasManual = a.method === "manual";
    if (b.method !== a.method) put("method", b.method);
    // addresses / gateway: given with a static address; dropped when leaving it (the installer does the same)
    if (manual && (addrs !== list(a.addresses).join(",") || b.method !== a.method)) put("addresses", addrs);
    else if (!manual && wasManual && a.addresses) put("addresses", "");
    if (manual && (gw !== a.gateway || b.method !== a.method)) put("gateway", gw);
    else if (!manual && wasManual && a.gateway) put("gateway", "");
    // a static IPv4 address gets no DNS from the network: none typed → the gateway (a home router
    // answers DNS), as the installer does — never a static address with no DNS at all
    let wantDns = dns;
    if (fam === 4 && manual && !dns && gw) wantDns = gw;
    if (wantDns !== list(a.dns).join(",")) put("dns", wantDns);
    if (!!b.ignoreAutoDns !== !!a.ignoreAutoDns) put("ignore-auto-dns", b.ignoreAutoDns ? "yes" : "no");
    const m = String(b.metric ?? "").trim();
    if (m !== String(a.metric ?? "")) put("route-metric", m === "" ? "-1" : m);
    return out;
}
// profile (from parse) + edited form → the nmcli argvs to run, in order ([] = nothing changed, null = a bad
// field or uuid): modify, then `connection up` for a profile in use
function applyArgvs(prof, form) {
    if (!prof || !UUID_RE.test(String(prof.uuid || "")) || Object.keys(check(form)).length) return null;
    const args = [];
    if (!!form.autoconnect !== !!prof.autoconnect) args.push("connection.autoconnect", form.autoconnect ? "yes" : "no");
    const mtu = String(form.mtu ?? "").trim();
    if (mtu !== prof.mtu) args.push((prof.type === "wifi" ? "802-11-wireless" : "802-3-ethernet") + ".mtu", mtu === "" ? "0" : mtu);
    const all = args.concat(_famArgs("ipv4.", prof.v4, form.v4, 4), _famArgs("ipv6.", prof.v6, form.v6, 6));
    if (!all.length) return [];
    const out = [["nmcli", "connection", "modify", "uuid", prof.uuid].concat(all)];
    if (prof.active) out.push(["nmcli", "-w", "30", "connection", "up", "uuid", prof.uuid]);
    return out;
}
// a fresh form from a profile (plain copy: the page edits it)
function formOf(prof) {
    return JSON.parse(JSON.stringify({ autoconnect: prof.autoconnect, mtu: prof.mtu, v4: prof.v4, v6: prof.v6 }));
}
// the DNS chips of a profile (6.156): the shell's presets (lib/vpnextra.js DNS_PRESETS, { id, servers })
// → which one the two fields hold ("auto": both empty — the global DNS when one is set, else the
// network's; "custom": anything else), and the two fields a pick fills
function _dnsKey(text) { return list(text).map(x => x.toLowerCase()).sort().join(","); }
function dnsFill(servers) {
    const l = list(servers);
    return { v4: l.filter(x => isV4(x.split("#")[0])).join(", "), v6: l.filter(x => isV6(x.split("#")[0])).join(", ") };
}
function dnsPick(presets, d4, d6) {
    const k = _dnsKey(list(d4).concat(list(d6)).join(","));
    if (!k) return "auto";
    const p = (presets || []).find(x => x.servers && _dnsKey(x.servers) === k);
    return p ? p.id : "custom";
}

// 6.101.1: a network's own DNS with backup providers (like the shared one): the main provider's servers,
// then each backup's in the order given — { v4, v6 } for the fields; null for an unknown id
function dnsFillFb(presets, id, fallbacks) {
    const by = k => (presets || []).find(x => x.id === k && x.servers);
    if (!by(id) || !(fallbacks || []).every(by)) return null;
    const ids = [id].concat((fallbacks || []).filter((k, i, a) => k !== id && a.indexOf(k) === i));
    const all = ids.map(k => dnsFill(by(k).servers));
    return { v4: all.map(f => f.v4).filter(x => x).join(", "), v6: all.map(f => f.v6).filter(x => x).join(", ") };
}
// …and back: { id: a preset | "auto" | "custom", fallbacks } — a preset when every server belongs to a
// provider whose IPv4 servers are all there (the first one's provider leads), else custom
function dnsPickFb(presets, d4, d6) {
    const all = list(d4).concat(list(d6)).map(x => x.split("#")[0].toLowerCase());
    if (!all.length) return { id: "auto", fallbacks: [] };
    const ps = (presets || []).filter(x => x.servers).map(x => ({ id: x.id, ips: list(x.servers).map(y => y.toLowerCase()) }));
    const order = [];
    for (const ip of all) {
        const p = ps.find(x => x.ips.indexOf(ip) >= 0);
        if (!p) return { id: "custom", fallbacks: [] };
        if (order.indexOf(p.id) < 0) order.push(p.id);
    }
    const whole = order.every(id => ps.find(x => x.id === id).ips.filter(isV4).every(ip => all.indexOf(ip) >= 0));
    return whole ? { id: order[0], fallbacks: order.slice(1) } : { id: "custom", fallbacks: [] };
}

// ── 6.156.1: a network keeps its own DNS or takes the shared one ──
// NetworkManager's global DNS (lib/globaldns.js) overrides every profile's, with no exception. So once a
// network keeps its own (config network.dnsOwn: uuids), the global file is dropped and the shared DNS
// (config network.dnsShared { servers, dot }) is written into every other wired / Wi-Fi profile instead
// ("per-profile" mode); with none left, back to the global file (when the root helper is there).
const ALL_ARGV = ["nmcli", "-t", "-f", "UUID,TYPE,ACTIVE,DEVICE", "connection", "show"];
// → [{ uuid, type, active, device }] of the wired and Wi-Fi profiles, saved ones too
function parseAll(text) {
    const out = [];
    for (const line of String(text || "").split("\n")) {
        const f = line.split(":");
        const type = TYPES[f[1]];
        if (type && UUID_RE.test(f[0] || "")) out.push({ uuid: f[0], type, active: f[2] === "yes", device: f[2] === "yes" ? (f[3] || "") : "" });
    }
    return out;
}
const DOT = ["no", "opportunistic", "yes"];
const DEV_RE = /^[A-Za-z0-9_.:][A-Za-z0-9_.:-]{0,14}$/;
// the shared DNS written into one profile ([] = the network's own again), then reapplied when in use
function sharedArgvs(prof, servers, dot) {
    if (!prof || !UUID_RE.test(String(prof.uuid || ""))) return null;
    const l = (servers || []).filter(x => x);
    const ip = x => String(x).split("#")[0];
    const v4 = l.filter(x => isV4(ip(x))), v6 = l.filter(x => isV6(ip(x)));
    if (v4.length + v6.length !== l.length) return null;
    const on = l.length > 0;
    const mode = !on ? "default" : DOT[dot === 0 || dot === 1 || dot === 2 ? dot : l.some(x => x.indexOf("#") >= 0) ? 1 : 0];
    const out = [["nmcli", "connection", "modify", "uuid", prof.uuid, "ipv4.dns", v4.join(","), "ipv6.dns", v6.join(","),
                  "ipv4.ignore-auto-dns", on ? "yes" : "no", "ipv6.ignore-auto-dns", on ? "yes" : "no", "connection.dns-over-tls", mode]];
    if (prof.active && DEV_RE.test(String(prof.device || ""))) out.push(["nmcli", "device", "reapply", prof.device]);
    return out;
}
// a loaded profile (parse) whose DNS is not the shared one yet
function needsShared(prof, servers) {
    return _dnsKey(list(prof.v4.dns).concat(list(prof.v6.dns)).join(",")) !== _dnsKey((servers || []).join(","));
}
// the own-list after marking one profile (no duplicates, kept in order)
function ownWith(own, uuid, on) {
    const l = (own || []).filter(u => u !== uuid && UUID_RE.test(String(u)));
    if (on && UUID_RE.test(String(uuid))) l.push(uuid);
    return l;
}

// ── 6.157.1: the wired card's own name — a systemd .link file (root helper lan-name, pkexec), then the
// profile bound to the new name; both hold from the next start (the card is renamed at boot) ──
const LAN_HELPER = "/usr/lib/hoangducdt/lan-name";
const LINK_PATH = "/etc/systemd/network/10-lan.link";
const LAN_NAME_RE = /^[A-Za-z0-9_-]{1,15}$/;
// "" | name (letters, digits, _ -; ≤ 15) | reserved (a kernel name: it may race the kernel at boot)
function lanNameCheck(name) {
    const n = String(name ?? "");
    if (!LAN_NAME_RE.test(n)) return "name";
    if (/^(eth|wlan|usb|wwan)[0-9]+$/.test(n) || n === "lo") return "reserved";
    return "";
}
// the file's text → { mac, name } ("" when not that form)
function parseLink(text) {
    const t = String(text ?? "");
    const mac = /^MACAddress=([0-9A-Fa-f:]{17})\s*$/m.exec(t), name = /^Name=([A-Za-z0-9_-]{1,15})\s*$/m.exec(t);
    return mac && name ? { mac: mac[1].toLowerCase(), name: name[1] } : { mac: "", name: "" };
}
function lanNameArgvs(prof, name) {
    const dev = prof && (prof.device || prof.iface);
    if (!prof || !UUID_RE.test(String(prof.uuid || "")) || !DEV_RE.test(String(dev || "")) || lanNameCheck(name)) return null;
    return [["pkexec", LAN_HELPER, "set", dev, name],
            ["nmcli", "connection", "modify", "uuid", prof.uuid, "connection.interface-name", name]];
}

// the system's own name again (next start): the profile no longer bound to a name (any wired card)
function lanClearArgvs(prof) {
    if (!prof || !UUID_RE.test(String(prof.uuid || ""))) return null;
    return [["pkexec", LAN_HELPER, "clear"], ["nmcli", "connection", "modify", "uuid", prof.uuid, "connection.interface-name", ""]];
}

if (typeof module !== "undefined") module.exports = { FIELDS, LIST_ARGV, parse, methods, sameSubnet, checkFam, check, applyArgvs, formOf, dnsFill, dnsPick, dnsFillFb, dnsPickFb, ALL_ARGV, parseAll, sharedArgvs, needsShared, ownWith, LAN_HELPER, LINK_PATH, lanNameCheck, parseLink, lanNameArgvs, lanClearArgvs, isV4, isV6 };
