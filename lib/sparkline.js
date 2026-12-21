const STYLES = ["off", "line", "bar", "gauge"];
function style(s) { return STYLES.indexOf(s) >= 0 ? s : "off"; }
function _clamp(v) { const n = Number(v); return isFinite(n) ? Math.max(0, Math.min(1, n)) : 0; }
function _last(values, n) { return (Array.isArray(values) ? values : []).slice(-n).map(_clamp); }

function linePoints(values, w, h, n) {
    const v = _last(values, n), step = n > 1 ? w / (n - 1) : 0, off = n - v.length;
    return v.map((s, i) => ({ x: Math.round((off + i) * step * 100) / 100, y: Math.round((1 - s) * h * 100) / 100 }));
}
function bars(values, w, h, n, gap) {
    const v = _last(values, n), bw = Math.max(1, Math.floor((w - gap * (n - 1)) / n)), off = n - v.length;
    return v.map((s, i) => ({ x: Math.round((off + i) * (bw + gap) * 100) / 100, w: bw, h: Math.max(1, Math.round(s * h * 100) / 100) }));
}
const NET_FLOOR = 65536;
function scaleNet(rates) {
    const sums = (Array.isArray(rates) ? rates : []).map(r => Math.max(0, Number(r && r.rx) || 0) + Math.max(0, Number(r && r.tx) || 0));
    const peak = Math.max(NET_FLOOR, ...sums);
    return sums.map(s => Math.round(s / peak * 1000) / 1000);
}

function pushSample(list, pct, n) {
    const out = Array.isArray(list) ? list.slice() : [];
    const v = Number(pct);
    if (!isFinite(v) || v < 0) return out;
    out.push(Math.min(1, v / 100));
    return out.slice(-n);
}

if (typeof module !== "undefined") module.exports = { STYLES, style, linePoints, bars, scaleNet, pushSample };
