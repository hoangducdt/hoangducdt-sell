// 6.148: the report after a play session (docs/6.148-session-report.md) — a game's whole session in a few
// numbers, from the frames the Game HUD's layer sends (services/GameSessions.qml): no frame list is kept,
// only the frametime sum (AVG) and a 50 µs histogram (1 % / 0.1 % low as lib/gamehud.js stats, MangoHud's
// way: frametimes slowest first, the one at floor(p * n - 1)), plus the hardware's highs and averages.

const BUCKET_US = 50;
function start(exe, nowMs) {
    return { exe: String(exe || ""), start: nowMs, last: nowMs, frames: 0, sumFt: 0, hist: {},
             gpuTempMax: -1, cpuTempMax: -1, gpuPowerSum: 0, gpuPowerN: 0, cpuPowerSum: 0, cpuPowerN: 0 };
}
// a batch of frametimes (µs), in place
function frames(s, fts, nowMs) {
    for (const ft of fts || []) {
        if (!(ft > 0)) continue;
        s.frames++; s.sumFt += ft;
        const b = Math.floor(ft / BUCKET_US);
        s.hist[b] = (s.hist[b] || 0) + 1;
    }
    s.last = nowMs;
    return s;
}
// one hardware reading (GameHud.hw; missing values -1), in place
function hw(s, h) {
    if (!h) return s;
    if (h.gpuTemp > s.gpuTempMax) s.gpuTempMax = h.gpuTemp;
    if (h.cpuTemp > s.cpuTempMax) s.cpuTempMax = h.cpuTemp;
    if (h.gpuPower >= 0) { s.gpuPowerSum += h.gpuPower; s.gpuPowerN++; }
    if (h.cpuPower >= 0) { s.cpuPowerSum += h.cpuPower; s.cpuPowerN++; }
    return s;
}
function _low(s, p) {
    if (!s.frames) return 0;
    const idx = Math.max(0, Math.floor(p * s.frames - 1));   // in the slowest-first order
    const keys = Object.keys(s.hist).map(Number).sort((a, b) => b - a);
    let seen = 0;
    for (const b of keys) {
        seen += s.hist[b];
        if (seen > idx) return 1e6 / (b * BUCKET_US + BUCKET_US / 2);
    }
    return 0;
}
function summary(s) {
    return { exe: s.exe, start: s.start, durMs: s.last - s.start, frames: s.frames,
             avg: s.frames ? 1e6 / (s.sumFt / s.frames) : 0, low1: _low(s, 0.01), low01: _low(s, 0.001),
             gpuTempMax: s.gpuTempMax, cpuTempMax: s.cpuTempMax,
             gpuPowerAvg: s.gpuPowerN ? s.gpuPowerSum / s.gpuPowerN : -1, cpuPowerAvg: s.cpuPowerN ? s.cpuPowerSum / s.cpuPowerN : -1 };
}
// the keys of the sessions with no frame for longer than gapMs
function ended(all, nowMs, gapMs) { return Object.keys(all || {}).filter(k => nowMs - all[k].last > gapMs); }
// worth a report: frames, and at least minMs long
function worth(sum, minMs) { return sum.frames > 0 && sum.durMs >= minMs; }

// ── the history: { exe: [summary, newest first] } ──
const PER_GAME = 20, GAMES = 50;
const FIELDS = ["start", "durMs", "frames", "avg", "low1", "low01", "gpuTempMax", "cpuTempMax", "gpuPowerAvg", "cpuPowerAvg"];
function _entry(e) {
    if (!e || typeof e !== "object" || !Number.isFinite(e.start) || !Number.isFinite(e.durMs)) return null;
    const o = {};
    for (const f of FIELDS) if (Number.isFinite(e[f])) o[f] = Math.round(e[f] * 10) / 10;
    return o;
}
function remember(hist, sum) {
    const out = Object.assign({}, hist || {});
    const e = _entry(sum);
    if (!e || !sum.exe) return out;
    out[sum.exe] = [e].concat(out[sum.exe] || []).slice(0, PER_GAME);
    const games = Object.keys(out).sort((a, b) => (out[b][0]?.start ?? 0) - (out[a][0]?.start ?? 0));
    for (const g of games.slice(GAMES)) delete out[g];
    return out;
}
function parseHistory(text) {
    let d;
    try { d = JSON.parse(String(text || "")); } catch (e) { return {}; }
    const out = {};
    if (!d || typeof d !== "object" || Array.isArray(d)) return out;
    for (const k of Object.keys(d)) {
        if (!Array.isArray(d[k]) || !k || k.length > 64) continue;
        const l = d[k].map(_entry).filter(Boolean).slice(0, PER_GAME);
        if (l.length) out[k] = l;
    }
    return out;
}

// ── the words ──
function _f(s, ...a) { return a.reduce((t, v, i) => t.split("%" + (i + 1)).join(String(v)), s); }
function duration(ms, tr) {
    const m = Math.max(1, Math.round(ms / 60000));
    return m >= 60 ? _f(tr("%1 giờ %2 phút"), Math.floor(m / 60), m % 60) : _f(tr("%1 phút"), m);
}
function text(sum, tr) {
    const r = v => Math.round(v);
    const parts = [_f(tr("AVG %1 FPS"), r(sum.avg)), "1% " + r(sum.low1), "0.1% " + r(sum.low01)];
    if (sum.gpuTempMax > 0) parts.push(_f(tr("GPU tối đa %1 °C"), r(sum.gpuTempMax)));
    if (sum.cpuTempMax > 0) parts.push(_f(tr("CPU tối đa %1 °C"), r(sum.cpuTempMax)));
    if (sum.gpuPowerAvg >= 0) parts.push("GPU " + r(sum.gpuPowerAvg) + " W");
    if (sum.cpuPowerAvg >= 0) parts.push("CPU " + r(sum.cpuPowerAvg) + " W");
    return { title: _f(tr("Phiên chơi %1: %2"), sum.exe, duration(sum.durMs, tr)), body: parts.join(" · ") };
}

if (typeof module !== "undefined") module.exports = { start, frames, hw, summary, ended, worth, remember, parseHistory, duration, text, PER_GAME, GAMES };
