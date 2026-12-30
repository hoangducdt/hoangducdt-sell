const FIELDS = ["connection.id", "connection.uuid", "connection.type", "connection.interface-name", "connection.autoconnect", "connection.metered",
    "ipv4.method", "ipv4.addresses", "ipv4.gateway", "ipv4.dns", "ipv4.ignore-auto-dns", "ipv4.route-metric",
    "ipv6.method", "ipv6.addresses", "ipv6.gateway", "ipv6.dns", "ipv6.ignore-auto-dns", "ipv6.route-metric",
    "802-3-ethernet.mtu", "802-11-wireless.mtu", "802-3-ethernet.cloned-mac-address", "802-11-wireless.cloned-mac-address", "GENERAL.STATE", "GENERAL.DEVICES"];
const TYPES = { "802-3-ethernet": "ethernet", "802-11-wireless": "wifi" };

const MACS = ["", "stable", "random", "permanent"];
const MAC_RE = /^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/;
const METERED = ["unknown", "yes", "no"];
const LIST_ARGV = ["sh", "-c",
    'u=$(nmcli -t -f UUID,TYPE connection show | awk -F: \'$2 == "802-3-ethernet" || $2 == "802-11-wireless" { print $1 }\'); '
    + '[ -z "$u" ] || nmcli -t -f ' + FIELDS.join(",") + ' connection show $u'];

const DEV_RE = /^[A-Za-z0-9_.:][A-Za-z0-9_.:-]{0,14}$/;
const UUID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const SNI_RE = /^[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/;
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
function isV4(s) { return ipV4(s); }
function isV6(s) { return ipV6(s); }
function isIp(s, fam) { return fam === 6 ? isV6(s) : isV4(s); }
function list(text) { return String(text ?? "").split(/[\s,]+/).filter(x => x && x !== "--"); }

function _fam(raw, fam) {
    const g = k => raw[(fam === 6 ? "ipv6." : "ipv4.") + k] ?? "";
    const metric = parseInt(g("route-metric"), 10);
    return { method: g("method") || "auto", addresses: list(g("addresses")).join(", "), gateway: g("gateway") === "--" ? "" : g("gateway"),
             dns: list(g("dns")).join(", "), ignoreAutoDns: g("ignore-auto-dns") === "yes", metric: isNaN(metric) || metric < 0 ? "" : String(metric) };
}
function _dash(s) { return !s || s === "--" ? "" : s; }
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
                   mac: _dash(r[r["connection.type"] + ".cloned-mac-address"]),
                   metered: METERED.indexOf(r["connection.metered"]) >= 0 ? r["connection.metered"] : "unknown",
                   v4: _fam(r, 4), v6: _fam(r, 6) });
    }
    return out.sort((a, b) => (b.active - a.active) || (a.type === b.type ? 0 : a.type === "ethernet" ? -1 : 1) || String(a.id).localeCompare(String(b.id)));
}

function blank(uuid) { return { id: "", uuid, type: "wifi", iface: "", device: "", active: false, state: "", autoconnect: true, mtu: "", mac: "", metered: "unknown", v4: _fam({}, 4), v6: _fam({}, 6) }; }

function split(profiles) {
    const idle = p => p.type === "wifi" && !p.active, l = profiles || [];
    return { main: l.filter(p => !idle(p)), saved: l.filter(idle) };
}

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
function sameSubnet(cidr, gw) {
    const [ip, p] = String(cidr).split("/"), pre = Number(p);
    if (!isV4(ip) || !isV4(gw) || !(pre >= 0 && pre <= 32)) return false;
    const size = Math.pow(2, 32 - pre);
    return Math.floor(_v4num(ip) / size) === Math.floor(_v4num(gw) / size);
}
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
    if (manual && (addrs !== list(a.addresses).join(",") || b.method !== a.method)) put("addresses", addrs);
    else if (!manual && wasManual && a.addresses) put("addresses", "");
    if (manual && (gw !== a.gateway || b.method !== a.method)) put("gateway", gw);
    else if (!manual && wasManual && a.gateway) put("gateway", "");
    let wantDns = dns;
    if (fam === 4 && manual && !dns && gw) wantDns = gw;
    if (wantDns !== list(a.dns).join(",")) put("dns", wantDns);
    if (!!b.ignoreAutoDns !== !!a.ignoreAutoDns) put("ignore-auto-dns", b.ignoreAutoDns ? "yes" : "no");
    const m = String(b.metric ?? "").trim();
    if (m !== String(a.metric ?? "")) put("route-metric", m === "" ? "-1" : m);
    return out;
}
function applyArgvs(prof, form) {
    if (!prof || !UUID_RE.test(String(prof.uuid || "")) || Object.keys(check(form)).length) return null;
    const args = [];
    if (!!form.autoconnect !== !!prof.autoconnect) args.push("connection.autoconnect", form.autoconnect ? "yes" : "no");
    const mtu = String(form.mtu ?? "").trim();
    if (mtu !== prof.mtu) args.push((prof.type === "wifi" ? "802-11-wireless" : "802-3-ethernet") + ".mtu", mtu === "" ? "0" : mtu);
    const metered = METERED.indexOf(form.metered) > 0 ? form.metered : "unknown";
    const mac = String(form.mac ?? "");
    if (mac !== (prof.mac || "") && (MACS.indexOf(mac) >= 0 || MAC_RE.test(mac))) args.push((prof.type === "wifi" ? "802-11-wireless" : "802-3-ethernet") + ".cloned-mac-address", mac);
    const live = !args.some(a => /mtu$|mac-address$/.test(a));
    if (metered !== (prof.metered || "unknown")) args.push("connection.metered", metered);
    const fams = _famArgs("ipv4.", prof.v4, form.v4, 4).concat(_famArgs("ipv6.", prof.v6, form.v6, 6));
    const all = args.concat(fams);
    if (!all.length) return [];
    const out = [["nmcli", "connection", "modify", "uuid", prof.uuid].concat(all)];
    if (prof.active && live && !fams.length && DEV_RE.test(String(prof.device || ""))) out.push(["nmcli", "device", "reapply", prof.device]);
    else if (prof.active) out.push(["nmcli", "-w", "30", "connection", "up", "uuid", prof.uuid]);
    return out;
}
function formOf(prof) {
    return JSON.parse(JSON.stringify({ autoconnect: prof.autoconnect, metered: prof.metered, mac: prof.mac, mtu: prof.mtu, v4: prof.v4, v6: prof.v6 }));
}
function _dnsKey(text) { return list(text).map(x => { const h = x.indexOf("#"); return h < 0 ? ipKey(x) : ipKey(x.slice(0, h)) + x.slice(h).toLowerCase(); }).sort().join(","); }
function autoKey(prof, servers) { return [prof.uuid, _dnsKey(list(prof.v4.dns).concat(list(prof.v6.dns)).join(",")), _dnsKey((servers || []).join(","))].join("|"); }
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

function dnsFillFb(presets, id, fallbacks) {
    const by = k => (presets || []).find(x => x.id === k && x.servers);
    if (!by(id) || !(fallbacks || []).every(by)) return null;
    const ids = [id].concat((fallbacks || []).filter((k, i, a) => k !== id && a.indexOf(k) === i));
    const all = ids.map(k => dnsFill(by(k).servers));
    return { v4: all.map(f => f.v4).filter(x => x).join(", "), v6: all.map(f => f.v6).filter(x => x).join(", ") };
}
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

const ALL_ARGV = ["nmcli", "-t", "-f", "UUID,TYPE,ACTIVE,DEVICE", "connection", "show"];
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
function needsShared(prof, servers) {
    return _dnsKey(list(prof.v4.dns).concat(list(prof.v6.dns)).join(",")) !== _dnsKey((servers || []).join(","));
}
function ownWith(own, uuid, on) {
    const l = (own || []).filter(u => u !== uuid && UUID_RE.test(String(u)));
    if (on && UUID_RE.test(String(uuid))) l.push(uuid);
    return l;
}

const LAN_HELPER = "/usr/lib/hoangducdt/lan-name";
const LINK_PATH = "/etc/systemd/network/10-lan.link";
const LAN_NAME_RE = /^[A-Za-z0-9_-]{1,15}$/;
function lanNameCheck(name) {
    const n = String(name ?? "");
    if (!LAN_NAME_RE.test(n)) return "name";
    if (/^(eth|wlan|usb|wwan)[0-9]+$/.test(n) || n === "lo") return "reserved";
    return "";
}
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

function lanClearArgvs(prof) {
    if (!prof || !UUID_RE.test(String(prof.uuid || ""))) return null;
    return [["pkexec", LAN_HELPER, "clear"], ["nmcli", "connection", "modify", "uuid", prof.uuid, "connection.interface-name", ""]];
}

if (typeof module !== "undefined") module.exports = { ipKey, FIELDS, LIST_ARGV, parse, blank, split, methods, sameSubnet, checkFam, check, applyArgvs, formOf, dnsFill, dnsPick, dnsFillFb, dnsPickFb, ALL_ARGV, parseAll, sharedArgvs, needsShared, autoKey, ownWith, LAN_HELPER, LINK_PATH, lanNameCheck, parseLink, lanNameArgvs, lanClearArgvs, isV4, isV6 };
