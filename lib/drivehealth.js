const ARGV = ["busctl", "--system", "--json=short", "call", "org.freedesktop.UDisks2", "/org/freedesktop/UDisks2",
    "org.freedesktop.DBus.ObjectManager", "GetManagedObjects"];
const U = "org.freedesktop.UDisks2.";
const STATES = { ok: "Tốt", warn: "Cần chú ý", fail: "Sắp hỏng", unknown: "Chưa có số đo" };
const REASONS = {
    failing: "Ổ tự báo sắp hỏng (SMART)", bad: "Có sector hỏng", attribute: "Một chỉ số SMART vượt ngưỡng", selftest: "Lần tự kiểm tra gần nhất có lỗi",
    heat: "Ổ đang nóng", spare: "Sắp hết vùng nhớ dự phòng", degraded: "Độ tin cậy giảm do lỗi", readonly: "Ổ đã chuyển sang chỉ đọc", other: "Ổ báo một cảnh báo khác"
};
const HDD_HOT = 60, SSD_HOT = 70;

function _get(iface, name) { const p = iface && iface[name]; return p ? p.data : undefined; }
function _path(ay) { return Array.isArray(ay) ? String.fromCharCode.apply(null, ay.filter(c => c > 0)) : ""; }
function _num(v, min) { return typeof v === "number" && isFinite(v) && v >= min ? v : null; }

function _ata(a, rotation) {
    const read = _get(a, "SmartSupported") === true && _get(a, "SmartEnabled") === true && _get(a, "SmartUpdated") > 0;
    if (!read) return { state: "unknown", reasons: [], temp: null, hours: null, bad: null };
    const kelvin = _num(_get(a, "SmartTemperature"), 1), secs = _num(_get(a, "SmartPowerOnSeconds"), 1), bad = _num(_get(a, "SmartNumBadSectors"), 0);
    const temp = kelvin === null ? null : Math.round(kelvin - 273.15);
    const reasons = [];
    if (_get(a, "SmartFailing") === true) reasons.push("failing");
    if (bad > 0) reasons.push("bad");
    if (_get(a, "SmartNumAttributesFailing") > 0) reasons.push("attribute");
    if (/^error_/.test(_get(a, "SmartSelftestStatus") || "")) reasons.push("selftest");
    if (temp !== null && temp >= (rotation === 0 ? SSD_HOT : HDD_HOT)) reasons.push("heat");
    return { state: reasons[0] === "failing" ? "fail" : reasons.length ? "warn" : "ok", reasons, temp, hours: secs === null ? null : Math.floor(secs / 3600), bad };
}

function _nvme(n) {
    if (!(_get(n, "SmartUpdated") > 0)) return { state: "unknown", reasons: [], temp: null, hours: null, bad: null };
    const kelvin = _num(_get(n, "SmartTemperature"), 1);
    const known = { spare: "spare", degraded: "degraded", readonly: "readonly", temperature: "heat" };
    const reasons = [];
    for (const w of _get(n, "SmartCriticalWarning") || []) {
        const r = known[w] || "other";
        if (reasons.indexOf(r) < 0) reasons.push(r);
    }
    if (/^(known|unknown)_seg_fail/.test(_get(n, "SmartSelftestStatus") || "")) reasons.push("selftest");
    const dead = reasons.some(r => r === "spare" || r === "degraded" || r === "readonly");
    return { state: dead ? "fail" : reasons.length ? "warn" : "ok", reasons, temp: kelvin === null ? null : Math.round(kelvin - 273.15),
             hours: _num(_get(n, "SmartPowerOnHours"), 1), bad: null };
}

function parse(text) {
    let objs;
    try { objs = JSON.parse(text).data[0]; } catch (e) { return []; }
    if (!objs || typeof objs !== "object") return [];
    const devs = {}, out = [];
    for (const p in objs) {
        const b = objs[p][U + "Block"];
        if (!b || objs[p][U + "Partition"]) continue;
        const d = _get(b, "Drive");
        if (d && !devs[d]) devs[d] = _path(_get(b, "PreferredDevice"));
    }
    for (const p in objs) {
        const d = objs[p][U + "Drive"], a = objs[p][U + "Drive.Ata"], n = objs[p][U + "NVMe.Controller"];
        if (!d || !(a || n)) continue;
        const name = [_get(d, "Vendor"), _get(d, "Model")].map(s => String(s || "").trim()).filter(s => s).join(" ");
        out.push(Object.assign({ key: _get(d, "Id") || p, name: name || devs[p] || p.split("/").pop(), dev: devs[p] || "", sort: _get(d, "SortKey") || "" },
                               a ? _ata(a, _get(d, "RotationRate")) : _nvme(n)));
    }
    return out.sort((x, y) => x.sort < y.sort ? -1 : x.sort > y.sort ? 1 : 0);
}

function step(seen, drives) {
    const next = Object.assign({}, seen), notices = [];
    for (const d of drives || []) {
        if (d.state === "fail" && !next[d.key]) { next[d.key] = true; notices.push(d); }
        else if (d.state === "ok" || d.state === "warn") delete next[d.key];
    }
    return { seen: next, notices };
}

function parseSeen(text) {
    let j;
    try { j = JSON.parse(text); } catch (e) { return {}; }
    const out = {};
    for (const k in j && typeof j === "object" ? j : {}) if (j[k] === true) out[k] = true;
    return out;
}

if (typeof module !== "undefined") module.exports = { ARGV, STATES, REASONS, parse, step, parseSeen };
