const row = (y, x, keys) => {
    const out = [];
    for (const k of keys) {
        const w = k.length > 2 ? k[2] : 1, h = k.length > 3 ? k[3] : 1;
        if (k[0]) out.push({ code: k[0], label: k[1], x, y, w, h });
        x += w;
    }
    return out;
};
const run = (from, labels) => labels.map((l, i) => [from + i, l]);
const WIDTH = 22.5, HEIGHT = 6.25;
const KEYS = [].concat(
    row(0, 0, [[1, "Esc"], [0, "", 1], ...run(59, ["F1", "F2", "F3", "F4"]), [0, "", 0.5], ...run(63, ["F5", "F6", "F7", "F8"]), [0, "", 0.5],
        [67, "F9"], [68, "F10"], [87, "F11"], [88, "F12"], [0, "", 0.25], [99, "PrtSc"], [70, "ScrLk"], [119, "Pause"]]),
    row(1.25, 0, [[41, "`"], ...run(2, ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-", "="]), [14, "Backspace", 2],
        [0, "", 0.25], [110, "Ins"], [102, "Home"], [104, "PgUp"], [0, "", 0.25], [69, "Num"], [98, "/"], [55, "*"], [74, "-"]]),
    row(2.25, 0, [[15, "Tab", 1.5], ...run(16, ["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P", "[", "]"]), [43, "\\", 1.5],
        [0, "", 0.25], [111, "Del"], [107, "End"], [109, "PgDn"], [0, "", 0.25], [71, "7"], [72, "8"], [73, "9"], [78, "+", 1, 2]]),
    row(3.25, 0, [[58, "Caps", 1.75], ...run(30, ["A", "S", "D", "F", "G", "H", "J", "K", "L", ";", "'"]), [28, "Enter", 2.25],
        [0, "", 3.5], [75, "4"], [76, "5"], [77, "6"]]),
    row(4.25, 0, [[42, "Shift", 2.25], ...run(44, ["Z", "X", "C", "V", "B", "N", "M", ",", ".", "/"]), [54, "Shift", 2.75],
        [0, "", 1.25], [103, "↑"], [0, "", 1.25], [79, "1"], [80, "2"], [81, "3"], [96, "Enter", 1, 2]]),
    row(5.25, 0, [[29, "Ctrl", 1.25], [125, "Super", 1.25], [56, "Alt", 1.25], [57, "Space", 6.25], [100, "Alt", 1.25], [126, "Super", 1.25],
        [127, "Menu", 1.25], [97, "Ctrl", 1.25], [0, "", 0.25], [105, "←"], [108, "↓"], [106, "→"], [0, "", 0.25], [82, "0", 2], [83, "."]]));
const OTHER = { 86: "<", 113: "Mute", 114: "Vol−", 115: "Vol+", 116: "Power", 140: "Calc", 142: "Sleep", 150: "WWW", 155: "Mail", 163: "Next", 164: "Play",
                165: "Prev", 166: "Stop", 172: "Home", 183: "F13", 184: "F14", 185: "F15", 186: "F16", 187: "F17", 188: "F18", 190: "F20", 191: "F21",
                193: "F23", 194: "F24", 224: "Light−", 225: "Light+", 248: "Mic" };
const ON_BOARD = {};
for (const k of KEYS) ON_BOARD[k.code] = k.label;
const evdev = scan => scan >= 8 ? scan - 8 : 0;
function keyName(code) { return ON_BOARD[code] ?? OTHER[code] ?? "#" + code; }

const BOUNCE_MS = 40;
const NO_TIMES = { n: 0, sum: 0, last: null, min: null, max: null };
function timed(t, ms) { return { n: t.n + 1, sum: t.sum + ms, last: ms, min: t.min === null ? ms : Math.min(t.min, ms), max: t.max === null ? ms : Math.max(t.max, ms) }; }
function average(t) { return t.n ? Math.round(t.sum / t.n) : null; }
var STATE0 = { held: [], count: {}, bounce: {}, up: {}, most: 0, last: null, at: {}, lastAt: null, hold: NO_TIMES, gap: null, repeat: null };
function step(s, id, down, now) {
    s = s || STATE0;
    const was = s.held.includes(id);
    if (down === was) return s;
    if (!down) return Object.assign({}, s, { held: s.held.filter(x => x !== id), up: Object.assign({}, s.up, { [id]: now }), hold: timed(s.hold, now - s.at[id]) });
    const held = s.held.concat([id]), bounced = s.up[id] !== undefined && now - s.up[id] < BOUNCE_MS;
    return { held, count: Object.assign({}, s.count, { [id]: (s.count[id] || 0) + 1 }),
             bounce: bounced ? Object.assign({}, s.bounce, { [id]: (s.bounce[id] || 0) + 1 }) : s.bounce,
             up: s.up, most: Math.max(s.most, held.length), last: id, at: Object.assign({}, s.at, { [id]: now }), lastAt: now,
             hold: s.hold, gap: s.lastAt === null ? null : now - s.lastAt, repeat: s.repeat };
}
function repeated(s, id, now) {
    if (!s.held.includes(id)) return s;
    const r = s.repeat, same = r && r.id === id && r.from === s.at[id];
    return Object.assign({}, s, { repeat: same ? { id, from: r.from, delay: r.delay, at: now, n: r.n + 1, sum: r.sum + now - r.at }
                                               : { id, from: s.at[id], delay: now - s.at[id], at: now, n: 0, sum: 0 } });
}
function repeatRate(r) { return r && r.n >= 5 && r.sum > 0 ? Math.round(1000 * r.n / r.sum) : null; }
function letGo(s) { return s.held.length ? Object.assign({}, s, { held: [], lastAt: null }) : Object.assign({}, s, { lastAt: null }); }
function others(s) { return Object.keys(s.count).map(Number).filter(c => ON_BOARD[c] === undefined); }
function boardSeen(s) { return KEYS.filter(k => s.count[k.code]).length; }
function bounces(s, name) { return Object.keys(s.bounce).map(k => name(k) + " ×" + s.bounce[k]).join(", "); }

const NOTCH = 120;
var WHEEL0 = { up: 0, down: 0, left: 0, right: 0 };
function wheel(w, dx, dy) {
    return { up: w.up + Math.max(0, dy) / NOTCH, down: w.down + Math.max(0, -dy) / NOTCH,
             left: w.left + Math.max(0, dx) / NOTCH, right: w.right + Math.max(0, -dx) / NOTCH };
}

var DPI0 = { access: "", now: "", levels: [], count: 0 };
function dpi(d, line) {
    const m = /^dpi ([1-9]\d*) ([1-9]\d*)$/.exec(line);
    if (!m) return /^(ready|none|denied)$/.test(line) ? Object.assign({}, d, { access: line }) : d;
    const x = Number(m[1]), levels = d.levels.includes(x) ? d.levels : d.levels.concat(x).sort((a, b) => a - b);
    return { access: d.access, now: m[1] === m[2] ? m[1] : m[1] + " × " + m[2], levels, count: d.count + 1 };
}

if (typeof module !== "undefined") module.exports = { WIDTH, HEIGHT, KEYS, evdev, keyName, BOUNCE_MS, STATE0, step, average, repeated, repeatRate, letGo, others, boardSeen, bounces, WHEEL0, wheel, DPI0, dpi };
