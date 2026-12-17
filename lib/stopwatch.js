// Stopwatch (6.22): { running, since (ms when last started), acc (ms counted before), laps: newest first }.

function initial() { return { running: false, since: 0, acc: 0, laps: [] }; }
function elapsed(s, now) { return s.acc + (s.running ? now - s.since : 0); }
function start(s, now) { return s.running ? s : Object.assign({}, s, { running: true, since: now }); }
function pause(s, now) { return s.running ? Object.assign({}, s, { running: false, acc: elapsed(s, now) }) : s; }
function lap(s, now) {
    if (!s.running) return s;
    const total = elapsed(s, now), prev = s.laps.length ? s.laps[0].total : 0;
    return Object.assign({}, s, { laps: [{ n: s.laps.length + 1, total, split: total - prev }].concat(s.laps) });
}
function reset() { return initial(); }
function _2(n) { return (n < 10 ? "0" : "") + n; }
function fmt(ms) {
    const cs = Math.floor(ms / 10) % 100, sec = Math.floor(ms / 1000), s = sec % 60, m = Math.floor(sec / 60) % 60, h = Math.floor(sec / 3600);
    return (h ? h + ":" + _2(m) : String(m)) + ":" + _2(s) + "." + _2(cs);
}

if (typeof module !== "undefined") module.exports = { initial, elapsed, start, pause, lap, reset, fmt };
