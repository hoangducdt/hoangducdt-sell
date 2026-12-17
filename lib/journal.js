// 6.98: dashboard → Nhật ký (services/Journal.qml): the systemd journal, filtered by level, scope
// (system / user), time range, a service and a text — read as JSON lines (journalctl -o json), shown
// newest first; "follow" opens the same filter live in a terminal.
// Plain functions (no .pragma): also loaded by node for the tests.

const MAX = 1000;
// -p N: that level and worse (0 emerg … 7 debug)
const LEVELS = [
    { prio: 3, label: "Lỗi" },
    { prio: 4, label: "Cảnh báo" },
    { prio: 5, label: "Lưu ý" },
    { prio: 6, label: "Thông tin" },
    { prio: 7, label: "Gỡ lỗi" }
];
const RANGES = {
    boot: ["-b"],
    prev: ["-b", "-1"],
    "1h": ["--since", "-1h"],
    today: ["--since", "today"]
};
const RANGE_IDS = ["boot", "1h", "today", "prev"];
const FIELDS = "MESSAGE,PRIORITY,SYSLOG_IDENTIFIER,_SYSTEMD_UNIT,_SYSTEMD_USER_UNIT,_COMM";
const UNIT_RE = /\.(service|scope|socket|timer|mount|slice|target|path|device|swap|automount)$/;

// a filter value handed to journalctl: one line, not an option
function _val(v) {
    const s = typeof v === "string" ? v.trim() : "";
    return s && !s.startsWith("-") && !/[\s\0]/.test(s) ? s : "";
}
function _text(v) {
    const s = typeof v === "string" ? v.trim() : "";
    return s && !s.startsWith("-") && !/[\n\r\0]/.test(s) ? s : "";
}

function _filter(o) {
    o = o || {};
    const out = [];
    if (o.scope === "user") out.push("--user");
    const prio = LEVELS.some(l => l.prio === o.prio) ? o.prio : 3;
    out.push("-p", "0.." + prio);
    out.push(...(RANGES[o.range] || RANGES.boot));
    const src = _val(o.source);
    if (src) out.push(UNIT_RE.test(src) ? "-u" : "-t", src);
    const text = _text(o.text);
    if (text) out.push("-g", text, "--case-sensitive=false");
    return out;
}

function argv(o) {
    const n = Math.max(50, Math.min(MAX, Math.round(Number((o || {}).limit)) || 300));
    return ["journalctl", "--no-pager", "-q", "-o", "json", "--output-fields=" + FIELDS, "-n", String(n)].concat(_filter(o));
}
// live, in a terminal: a range that is over (the previous boot) shows it whole instead
function followArgv(o) {
    const f = _filter(o);
    return ["journalctl"].concat(f, (o || {}).range === "prev" ? ["-e"] : ["-f"]);
}

function _utf8(bytes) {
    try { return decodeURIComponent(bytes.map(b => "%" + (b & 255).toString(16).padStart(2, "0")).join("")); }
    catch (e) { return String.fromCharCode.apply(null, bytes.map(b => b & 255)); }
}
function _str(v) {
    if (typeof v === "string") return v;
    if (Array.isArray(v) && v.every(b => typeof b === "number")) return _utf8(v);
    return "";
}

function parse(text) {
    const out = [];
    for (const line of String(text || "").split("\n")) {
        if (!line || line[0] !== "{") continue;
        let o;
        try { o = JSON.parse(line); } catch (e) { continue; }
        const message = _str(o.MESSAGE).replace(/\s+$/, "");
        const prio = Number(o.PRIORITY);
        out.push({
            time: Math.floor(Number(o.__REALTIME_TIMESTAMP) / 1000) || 0,
            prio: Number.isInteger(prio) ? prio : 6,
            source: _str(o.SYSLOG_IDENTIFIER) || _str(o._SYSTEMD_USER_UNIT) || _str(o._SYSTEMD_UNIT) || _str(o._COMM),
            message,
            first: message.split("\n")[0]
        });
    }
    return out.reverse();
}

function level(prio) { return prio <= 3 ? "err" : prio === 4 ? "warn" : "info"; }

function sources(entries, cap) {
    const n = {};
    for (const e of entries || []) if (e.source) n[e.source] = (n[e.source] || 0) + 1;
    return Object.keys(n).map(source => ({ source, count: n[source] }))
        .sort((a, b) => b.count - a.count || a.source.localeCompare(b.source)).slice(0, cap);
}

if (typeof module !== "undefined") module.exports = { MAX, LEVELS, RANGES, RANGE_IDS, argv, followArgv, parse, level, sources };
