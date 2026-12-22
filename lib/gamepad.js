function hasGameButtons(key) {
    const words = String(key || "").trim().split(/\s+/).filter(Boolean);
    const w = words[words.length - 5];
    if (!w || !/^[0-9a-f]+$/i.test(w)) return false;
    const hex = ("0000000000000000" + w).slice(-16);
    return parseInt(hex.slice(0, 8), 16) !== 0;
}

function parseDevices(text) {
    const out = [];
    for (const block of String(text || "").split(/\n\s*\n/)) {
        let name = "", uniq = "", handlers = "", key = "", abs = "", vendor = "", product = "", ff = "";
        for (const line of block.split("\n")) {
            let m;
            if ((m = /^I: .*\bVendor=([0-9a-f]{4})/i.exec(line))) {
                vendor = m[1].toLowerCase();
                product = ((/\bProduct=([0-9a-f]{4})/i.exec(line) || [])[1] || "").toLowerCase();
            }
            else if ((m = /^N: Name="(.*)"\s*$/.exec(line))) name = m[1].trim();
            else if ((m = /^U: Uniq=(.*)$/.exec(line))) uniq = m[1].trim();
            else if ((m = /^H: Handlers=(.*)$/.exec(line))) handlers = m[1];
            else if ((m = /^B: KEY=(.*)$/.exec(line))) key = m[1].trim();
            else if ((m = /^B: ABS=(.*)$/.exec(line))) abs = m[1].trim();
            else if ((m = /^B: FF=(.*)$/.exec(line))) ff = m[1].trim();
        }
        const js = /\b(js\d+)\b/.exec(handlers), ev = /\b(event\d+)\b/.exec(handlers);
        if (!js || !hasGameButtons(key)) continue;
        out.push({ name: name || js[1], js: js[1], event: ev ? ev[1] : "", uniq, key, abs, vendor, product, rumble: bits(ff).includes(0x50) });
    }
    return out;
}

function _fold(s) { return String(s || "").toLowerCase().replace(/\s+/g, " ").trim(); }

function batteryOf(pad, pads, devs) {
    const list = Array.isArray(devs) ? devs : [];
    const n = _fold(pad && pad.name);
    const hit = list.find(d => { const m = _fold(d.model); return m !== "" && n !== "" && (n.indexOf(m) >= 0 || m.indexOf(n) >= 0); });
    const d = hit || ((pads || []).length === 1 && list.length === 1 ? list[0] : null);
    return d ? { level: d.level, charging: !!d.charging } : null;
}

const LOW = 0.15;
function chip(pads, T) {
    const p = Array.isArray(pads) ? pads : [];
    if (!p.length) return { shown: false, text: "", low: false, tip: "" };
    const withB = p.filter(x => x.battery);
    const min = withB.length ? withB.reduce((a, b) => b.battery.level < a.battery.level ? b : a) : null;
    const pct = b => Math.round(b.level * 100) + "%";
    return {
        shown: true,
        text: min ? pct(min.battery) : "",
        low: !!min && !min.battery.charging && min.battery.level <= LOW,
        tip: p.map(x => x.name + (x.battery ? " · " + pct(x.battery) + (x.battery.charging ? " · " + T("đang sạc") : "") : "")).join("\n")
    };
}

function parseEvent(line) {
    const b = String(line || "").trim().split(/\s+/).map(Number);
    if (b.length !== 8 || b.some(x => !Number.isInteger(x) || x < 0 || x > 255)) return null;
    let v = b[4] + b[5] * 256;
    if (v >= 32768) v -= 65536;
    const t = b[6] & 0x7f;
    if (t !== 1 && t !== 2) return null;
    return { kind: t === 1 ? "button" : "axis", init: (b[6] & 0x80) !== 0, number: b[7], value: v, time: b[0] + b[1] * 256 + b[2] * 65536 + b[3] * 16777216 };
}
function press(held, ev) {
    const h = Array.isArray(held) ? held.slice() : [];
    if (!ev || ev.kind !== "button") return h;
    const i = h.indexOf(ev.number);
    if (ev.value && i < 0) h.push(ev.number);
    if (!ev.value && i >= 0) h.splice(i, 1);
    return h.sort((a, b) => a - b);
}
function _within(small, big) { return small.every(x => big.indexOf(x) >= 0); }
function fired(prev, held, bindings) {
    const p = prev || [], h = held || [];
    const now = (Array.isArray(bindings) ? bindings : []).filter(b => _within(b.buttons, h) && !_within(b.buttons, p));
    return now.filter(b => !now.some(o => o !== b && o.buttons.length > b.buttons.length && _within(b.buttons, o.buttons)));
}
const ACTIONS = ["desk", "hud", "screenshot", "launcher", "mic", "record", "couch"];
const MAX_BUTTONS = 3;
function cleanBindings(list) {
    const out = [];
    for (const b of Array.isArray(list) ? list : []) {
        if (!b || ACTIONS.indexOf(b.action) < 0 || !Array.isArray(b.buttons)) continue;
        const btn = b.buttons.filter((x, i, a) => Number.isInteger(x) && x >= 0 && x < 256 && a.indexOf(x) === i).sort((x, y) => x - y);
        if (!btn.length || btn.length > MAX_BUTTONS || btn.length !== new Set(b.buttons).size) continue;
        if (out.some(o => o.buttons.join() === btn.join())) continue;
        out.push({ buttons: btn, action: b.action });
    }
    return out;
}
function recordStep(r, held) {
    const h = held || [];
    const max = h.length > r.max.length ? h.slice(0, MAX_BUTTONS) : r.max;
    return { max, done: max.length > 0 && h.length === 0 };
}


function bits(bitmap) {
    const words = String(bitmap || "").trim().split(/\s+/).filter(Boolean);
    if (!words.every(w => /^[0-9a-f]+$/i.test(w))) return [];
    const out = [];
    words.reverse().forEach((w, i) => {
        const hex = ("0000000000000000" + w).slice(-16);
        for (let half = 0; half < 2; half++) {
            const v = parseInt(hex.slice(half ? 0 : 8, half ? 8 : 16), 16);
            for (let b = 0; b < 32; b++) if (v & (2 ** b)) out.push(i * 64 + half * 32 + b);
        }
    });
    return out.sort((a, b) => a - b);
}
const BTN_MISC = 0x100, BTN_JOYSTICK = 0x120;
function jsMap(keyBits, absBits, vendor) {
    const k = (keyBits || []).filter(c => c >= BTN_MISC).sort((a, b) => a - b);
    let buttons = k.filter(c => c >= BTN_JOYSTICK).concat(k.filter(c => c < BTN_JOYSTICK));
    if (vendor !== "054c" && vendor !== "057e") buttons = buttons.map(c => c === 0x133 ? 0x134 : c === 0x134 ? 0x133 : c);
    return { buttons, axes: (absBits || []).slice().sort((a, b) => a - b) };
}
const CONTROL = { 0x130: "south", 0x131: "east", 0x133: "north", 0x134: "west", 0x136: "lb", 0x137: "rb", 0x138: "lt2", 0x139: "rt2",
                  0x13a: "select", 0x13b: "start", 0x13c: "mode", 0x13d: "l3", 0x13e: "r3",
                  0x220: "dup", 0x221: "ddown", 0x222: "dleft", 0x223: "dright" };
const AXIS = { 0: "lx", 1: "ly", 2: "lt", 3: "rx", 4: "ry", 5: "rt", 9: "rt", 10: "lt", 0x10: "hatx", 0x11: "haty" };
const STICK_ON_Z = { 2: "rx", 5: "ry" };
function faceLabels(vendor) {
    if (vendor === "054c") return { south: "✕", east: "○", north: "△", west: "□" };
    if (vendor === "057e") return { south: "B", east: "A", north: "X", west: "Y" };
    return { south: "A", east: "B", north: "Y", west: "X" };
}
function readDirect(vendor) { return ["054c", "057e", "28de"].includes(vendor); }
var TESTER0 = { held: {}, axes: {}, extra: [] };
function testerStep(s, ev, map) {
    if (!ev) return s;
    s = s || TESTER0;
    if (ev.kind === "button") {
        const c = CONTROL[(map.buttons || [])[ev.number]];
        if (c) return { held: Object.assign({}, s.held, { [c]: !!ev.value }), axes: s.axes, extra: s.extra };
        const extra = s.extra.filter(n => n !== ev.number);
        if (ev.value) extra.push(ev.number);
        return { held: s.held, axes: s.axes, extra: extra.sort((a, b) => a - b) };
    }
    const a = axisName(map, ev.number);
    if (!a) return s;
    const v = Math.max(-1, Math.min(1, ev.value / 32767));
    return { held: s.held, axes: Object.assign({}, s.axes, { [a]: a === "lt" || a === "rt" ? (v + 1) / 2 : v }), extra: s.extra };
}
function dpad(s) {
    const h = (s && s.held) || {}, a = (s && s.axes) || {};
    return { up: !!h.dup || (a.haty ?? 0) < -0.5, down: !!h.ddown || (a.haty ?? 0) > 0.5,
             left: !!h.dleft || (a.hatx ?? 0) < -0.5, right: !!h.dright || (a.hatx ?? 0) > 0.5 };
}

var RAW0 = { buttons: {}, axes: {}, time: 0 };
function rawStep(r, ev) {
    r = r || RAW0;
    if (!ev) return r;
    const b = Object.assign({}, r.buttons), a = Object.assign({}, r.axes);
    if (ev.kind === "button") b[ev.number] = ev.value ? 1 : 0;
    else a[ev.number] = Math.max(-1, Math.min(1, ev.value / 32767));
    return { buttons: b, axes: a, time: Number.isFinite(ev.time) ? ev.time : r.time };
}
function buttonName(map, n) { return CONTROL[((map && map.buttons) || [])[n]] || ""; }
function axisName(map, n) {
    const axes = (map && map.axes) || [], c = axes[n];
    return (axes.indexOf(3) < 0 && STICK_ON_Z[c]) || AXIS[c] || "";
}

const BINS = 36;
function circleStep(c, x, y) {
    const m = (c && c.max) ? c.max.slice() : new Array(BINS).fill(0);
    const r = Math.hypot(x, y);
    if (r > 0.3) {
        const i = Math.floor(((Math.atan2(y, x) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI) * BINS) % BINS;
        if (r > m[i]) m[i] = r;
    }
    return { max: m };
}
function circleStats(c) {
    const seen = ((c && c.max) || []).filter(v => v > 0);
    if (!seen.length) return { coverage: 0, error: -1 };
    return { coverage: seen.length / BINS, error: seen.reduce((t, v) => t + Math.abs(v - 1), 0) / seen.length * 100 };
}

if (typeof module !== "undefined") module.exports = { hasGameButtons, parseDevices, batteryOf, chip, LOW, parseEvent, press, fired, ACTIONS, cleanBindings, recordStep, bits, jsMap, CONTROL, faceLabels, readDirect, TESTER0, testerStep, dpad, RAW0, rawStep, buttonName, axisName, BINS, circleStep, circleStats };
