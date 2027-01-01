const HELPER = "/usr/lib/hoangducdt/firewall";
const CONF = "/etc/ufw/ufw.conf";
const RULES = ["/etc/ufw/user.rules", "/etc/ufw/user6.rules"];
const LAN = ["192.168.0.0/16", "10.0.0.0/8", "172.16.0.0/12"];

const PORT_RE = /^[0-9]{1,5}(:[0-9]{1,5})?$/;
const APP_RE = /^[A-Za-z0-9._-]{1,40}$/;
const V4_RE = /^([0-9]{1,3}\.){3}[0-9]{1,3}(\/[0-9]{1,2})?$/;
const V6_RE = /^[0-9A-Fa-f:]{2,39}(\/[0-9]{1,3})?$/;

function enabled(confText) { return /^\s*ENABLED\s*=\s*yes\s*$/m.test(String(confText || "")); }

function portOk(p) {
    if (!PORT_RE.test(String(p))) return false;
    const [a, b] = String(p).split(":").map(Number);
    return a >= 1 && a <= 65535 && (b === undefined || (b >= a && b <= 65535));
}
function srcOk(s) { return s === "any" || V4_RE.test(s) || (s.indexOf(":") >= 0 && V6_RE.test(s)); }

function parseRules(text) {
    const out = [];
    for (const line of String(text || "").split("\n")) {
        const m = /^### tuple ### (\S.*)$/.exec(line.trim());
        if (!m) continue;
        const f = m[1].replace(/\s+comment=\S*$/, "").split(/\s+/);
        if (f.length !== 7 && f.length !== 9) continue;
        const [action, proto, dport, dst, , src] = f;
        if (f[f.length - 1] !== "in" || (dst !== "0.0.0.0/0" && dst !== "::/0")) continue;
        const app = f.length === 9 && f[6] !== "-" ? decodeURIComponent(f[6]) : "";
        out.push({ action, proto, port: app ? "" : dport, app, src: src === "0.0.0.0/0" || src === "::/0" ? "any" : src });
    }
    return out;
}

function groups(rules) {
    const by = {};
    for (const r of rules) {
        if (r.action !== "allow") continue;
        const k = r.app ? "app:" + r.app : r.port;
        const g = by[k] || (by[k] = { key: k, port: r.port, app: r.app, protos: [], srcs: [], specs: [] });
        if (g.protos.indexOf(r.proto) < 0) g.protos.push(r.proto);
        if (g.srcs.indexOf(r.src) < 0) g.srcs.push(r.src);
        const s = spec(r);
        if (g.specs.indexOf(s) < 0) g.specs.push(s);
    }
    return Object.keys(by).map(k => {
        const g = by[k];
        g.protos.sort();
        g.lan = g.srcs.length === LAN.length && LAN.every(n => g.srcs.indexOf(n) >= 0);
        return g;
    }).sort((a, b) => (parseInt(a.port, 10) || 1e6) - (parseInt(b.port, 10) || 1e6) || a.key.localeCompare(b.key));
}

function spec(r) { return r.app ? "app:" + r.app + "/" + r.src : r.port + "/" + r.proto + "/" + r.src; }
function specOk(s) {
    const m = /^(app:([^/]+)|([0-9:]+)\/(tcp|udp|any))\/(.+)$/.exec(String(s));
    if (!m || !srcOk(m[5])) return false;
    if (m[2] !== undefined) return APP_RE.test(m[2]);
    return portOk(m[3]) && !(m[4] === "any" && m[3].indexOf(":") >= 0);
}
function specsFor(port, proto, scope) {
    const p = String(port || "").trim().replace("-", ":");
    if (!portOk(p) || ["tcp", "udp", "both"].indexOf(proto) < 0 || ["lan", "any"].indexOf(scope) < 0) return null;
    const out = [];
    for (const pr of proto === "both" ? ["tcp", "udp"] : [proto])
        for (const s of scope === "lan" ? LAN : ["any"]) out.push(p + "/" + pr + "/" + s);
    return out;
}

const PRESETS = [
    { id: "localsend", name: "LocalSend", icon: "share", specs: specsFor("53317", "both", "lan") },
    { id: "kdeconnect", name: "KDE Connect", icon: "smartphone", specs: specsFor("1714:1764", "both", "lan") },
    { id: "tv", name: "Phát lên TV", icon: "cast", specs: specsFor("42610", "tcp", "lan").concat(specsFor("42611", "udp", "lan")) },
    { id: "vnc", name: "VNC", icon: "desktop_windows", specs: specsFor("5900", "tcp", "lan") },
    { id: "ssh", name: "SSH", icon: "terminal", specs: specsFor("22", "tcp", "lan") }
];
function presetOn(rules, preset) {
    const have = {};
    for (const r of rules) if (r.action === "allow" && !r.app) have[spec(r)] = true;
    return preset.specs.every(s => have[s] || have[s.split("/").slice(0, 2).join("/") + "/any"]);
}

function helperArgv(op, specs) {
    if (op === "enable" || op === "disable") return ["pkexec", HELPER, op];
    const list = Array.from(specs || []);
    if ((op !== "add" && op !== "del") || !list.length || list.length > 24 || !list.every(specOk)) return null;
    return ["pkexec", HELPER, op].concat(list);
}

if (typeof module !== "undefined") module.exports = { HELPER, CONF, RULES, LAN, PRESETS, enabled, portOk, srcOk, parseRules, groups, spec, specOk, specsFor, presetOn, helperArgv };
