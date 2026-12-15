// 6.43: small graphs on the bar's resources module (bar.sysmon.graph): a line or bars over the last
// samples, or a gauge of the newest one. Samples are 0..1 (SysInfo.perfHistory); network speed is
// scaled to its own peak in the window.

const STYLES = ["off", "line", "bar", "gauge"];
function style(s) { return STYLES.indexOf(s) >= 0 ? s : "off"; }
function _clamp(v) { const n = Number(v); return isFinite(n) ? Math.max(0, Math.min(1, n)) : 0; }
function _last(values, n) { return (Array.isArray(values) ? values : []).slice(-n).map(_clamp); }

// [{ x, y }] for a polyline: n slots across w, right-aligned
function linePoints(values, w, h, n) {
    const v = _last(values, n), step = n > 1 ? w / (n - 1) : 0, off = n - v.length;
    return v.map((s, i) => ({ x: Math.round((off + i) * step * 100) / 100, y: Math.round((1 - s) * h * 100) / 100 }));
}
// [{ x, w, h }]: n bars with a gap, right-aligned; at least 1 px tall
function bars(values, w, h, n, gap) {
    const v = _last(values, n), bw = Math.max(1, Math.floor((w - gap * (n - 1)) / n)), off = n - v.length;   // whole px: crisp
    return v.map((s, i) => ({ x: Math.round((off + i) * (bw + gap) * 100) / 100, w: bw, h: Math.max(1, Math.round(s * h * 100) / 100) }));
}
const NET_FLOOR = 65536;   // B/s: below this the graph stays low (idle is not a full-height line)
function scaleNet(rates) {
    const sums = (Array.isArray(rates) ? rates : []).map(r => Math.max(0, Number(r && r.rx) || 0) + Math.max(0, Number(r && r.tx) || 0));
    const peak = Math.max(NET_FLOOR, ...sums);
    return sums.map(s => Math.round(s / peak * 1000) / 1000);
}

// 6.43.1: a custom module's history — a percentage (0..100; < 0 = none) appended as 0..1, the last n kept
function pushSample(list, pct, n) {
    const out = Array.isArray(list) ? list.slice() : [];
    const v = Number(pct);
    if (!isFinite(v) || v < 0) return out;
    out.push(Math.min(1, v / 100));
    return out.slice(-n);
}

if (typeof module !== "undefined") module.exports = { STYLES, style, linePoints, bars, scaleNet, pushSample };
