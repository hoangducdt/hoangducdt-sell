// 6.119: gamepads (docs/6.119-gamepad.md) — the ones plugged in (/proc/bus/input/devices), their battery
// (UPower's gaming-input devices), and (6.119.2) button combos read from /dev/input/jsN.

// KEY= is a bitmap in 64-bit hex words, the lowest last. BTN_JOYSTICK (0x120 = 288) … BTN_THUMBR (0x13e)
// are bits 32–63 of word 4: a pad or a joystick has one of them (a keyboard announcing a joystick port
// has none).
function hasGameButtons(key) {
    const words = String(key || "").trim().split(/\s+/).filter(Boolean);
    const w = words[words.length - 5];
    if (!w || !/^[0-9a-f]+$/i.test(w)) return false;
    const hex = ("0000000000000000" + w).slice(-16);
    return parseInt(hex.slice(0, 8), 16) !== 0;
}

// /proc/bus/input/devices → [{ name, js, event, uniq }]: the blocks with a jsN handler and game buttons
function parseDevices(text) {
    const out = [];
    for (const block of String(text || "").split(/\n\s*\n/)) {
        let name = "", uniq = "", handlers = "", key = "";
        for (const line of block.split("\n")) {
            let m;
            if ((m = /^N: Name="(.*)"\s*$/.exec(line))) name = m[1].trim();
            else if ((m = /^U: Uniq=(.*)$/.exec(line))) uniq = m[1].trim();
            else if ((m = /^H: Handlers=(.*)$/.exec(line))) handlers = m[1];
            else if ((m = /^B: KEY=(.*)$/.exec(line))) key = m[1];
        }
        const js = /\b(js\d+)\b/.exec(handlers), ev = /\b(event\d+)\b/.exec(handlers);
        if (!js || !hasGameButtons(key)) continue;
        out.push({ name: name || js[1], js: js[1], event: ev ? ev[1] : "", uniq });
    }
    return out;
}

function _fold(s) { return String(s || "").toLowerCase().replace(/\s+/g, " ").trim(); }

// A pad's battery among UPower's gaming-input devices ({ model, level 0..1, charging }): the one whose
// model and the pad's name contain each other, else — one pad, one battery — that one; else null
function batteryOf(pad, pads, devs) {
    const list = Array.isArray(devs) ? devs : [];
    const n = _fold(pad && pad.name);
    const hit = list.find(d => { const m = _fold(d.model); return m !== "" && n !== "" && (n.indexOf(m) >= 0 || m.indexOf(n) >= 0); });
    const d = hit || ((pads || []).length === 1 && list.length === 1 ? list[0] : null);
    return d ? { level: d.level, charging: !!d.charging } : null;
}

const LOW = 0.15;
// The bar chip: shown with a pad; text = the lowest battery known ("" when none has one); low ≤ 15 %
// unless charging; tip = a line per pad. pads: [{ name, battery }]; T translates.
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

// ── 6.119.2: button combos ──
// a js_event as `od -An -v -tu1 -w8` prints it: time (4 bytes), value (int16, little endian), type
// (1 button, 2 axis; | 0x80 = the state sent when the device is opened), number
function parseEvent(line) {
    const b = String(line || "").trim().split(/\s+/).map(Number);
    if (b.length !== 8 || b.some(x => !Number.isInteger(x) || x < 0 || x > 255)) return null;
    let v = b[4] + b[5] * 256;
    if (v >= 32768) v -= 65536;
    const t = b[6] & 0x7f;
    if (t !== 1 && t !== 2) return null;
    return { kind: t === 1 ? "button" : "axis", init: (b[6] & 0x80) !== 0, number: b[7], value: v };
}
// the buttons held after an event (sorted)
function press(held, ev) {
    const h = Array.isArray(held) ? held.slice() : [];
    if (!ev || ev.kind !== "button") return h;
    const i = h.indexOf(ev.number);
    if (ev.value && i < 0) h.push(ev.number);
    if (!ev.value && i >= 0) h.splice(i, 1);
    return h.sort((a, b) => a - b);
}
function _within(small, big) { return small.every(x => big.indexOf(x) >= 0); }
// the combos completed by going from `prev` to `held` (all their buttons held now, not before); one
// inside another completed at the same time gives way to it
function fired(prev, held, bindings) {
    const p = prev || [], h = held || [];
    const now = (Array.isArray(bindings) ? bindings : []).filter(b => _within(b.buttons, h) && !_within(b.buttons, p));
    return now.filter(b => !now.some(o => o !== b && o.buttons.length > b.buttons.length && _within(b.buttons, o.buttons)));
}
// what a combo can do (services/Gamepads.qml runs them)
const ACTIONS = ["desk", "hud", "screenshot", "launcher", "mic", "record"];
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
// recording a combo: the biggest set held (at most 3), done once everything is let go after a press
function recordStep(r, held) {
    const h = held || [];
    const max = h.length > r.max.length ? h.slice(0, MAX_BUTTONS) : r.max;
    return { max, done: max.length > 0 && h.length === 0 };
}

if (typeof module !== "undefined") module.exports = { hasGameButtons, parseDevices, batteryOf, chip, LOW, parseEvent, press, fired, ACTIONS, cleanBindings, recordStep };
