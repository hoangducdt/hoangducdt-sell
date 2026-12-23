const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../sddm/hoangducdt/layout.js");

test("fromLegacy: the old card position / clock style become widgets", () => {
    const c = L.fromLegacy({ position: "center", clock: "large" });
    const card = c.widgets.find(w => w.type === "card"), clock = c.widgets.find(w => w.type === "clock");
    assert.equal(card.x, 0.5);
    assert.ok(clock.y < card.y);
    assert.equal(clock.style, "large");
    const l = L.fromLegacy({ position: "left", clock: "stacked" });
    assert.ok(l.widgets.find(w => w.type === "card").x < 0.5);
    assert.ok(l.widgets.find(w => w.type === "clock").x > 0.5);
    assert.ok(!L.fromLegacy({ position: "right", clock: "none" }).widgets.some(w => w.type === "clock"));
    assert.ok(L.fromLegacy({}).widgets.some(w => w.type === "buttons"));
});

test("normalize: clamps, drops unknown types, always keeps one login card", () => {
    const n = L.normalize({ widgets: [{ type: "clock", x: 2, y: -1, scale: 9, style: "weird" }, { type: "nope" }, { type: "card", x: 0.3, y: 0.4 }, { type: "card", x: 0.9, y: 0.9 }] });
    assert.deepEqual(n.widgets.map(w => w.type), ["clock", "card"]);
    const ck = n.widgets[0];
    assert.deepEqual([ck.x, ck.y], [1, 0]);
    assert.ok(ck.w > 0 && ck.h > 0 && ck.scale === undefined);
    assert.ok(L.normalize({ widgets: [] }).widgets.some(w => w.type === "card"));
    assert.ok(L.normalize(null).widgets.some(w => w.type === "card"));
});

test("place: a widget's centre at (x, y) of the screen, kept inside it", () => {
    assert.deepEqual(L.place({ x: 0.5, y: 0.5 }, 1920, 1080, 400, 200), { x: 760, y: 440 });
    assert.deepEqual(L.place({ x: 0, y: 1 }, 1920, 1080, 400, 200), { x: 0, y: 880 });
    assert.deepEqual(L.place({ x: 1, y: 0 }, 1920, 1080, 400, 200), { x: 1520, y: 0 });
});

test("encode/decode: survives theme.conf (base64, no commas or quotes), any text", () => {
    const lay = L.setOpt(L.add(L.fromLegacy({ position: "left", clock: "minimal" }), "text"), "text1", "text", "Chào buổi sáng ☀ — 你好");
    const s = L.encode(lay);
    assert.match(s, /^[A-Za-z0-9+/=]+$/);
    assert.deepEqual(L.decode(s), L.normalize(lay));
    assert.deepEqual(L.decode("garbage!!"), null);
    assert.deepEqual(L.decode(""), null);
});

test("addable: widgets that can be added (one each), the card never removable", () => {
    const lay = L.normalize({ widgets: [{ type: "card", x: 0.5, y: 0.5 }] });
    assert.deepEqual(L.addable(lay).sort(), ["buttons", "date", "notifs"].concat(L.DESK).sort());
    assert.equal(L.removable("card"), false);
    assert.equal(L.removable("clock"), true);
    const added = L.add(lay, "date");
    assert.ok(added.widgets.some(w => w.type === "date"));
    assert.deepEqual(L.add(added, "date"), added);
    assert.deepEqual(L.remove(added, "card"), added);
    assert.ok(!L.remove(added, "date").widgets.some(w => w.type === "date"));
});

test("userConf carries the encoded layout; the config merge keeps a saved layout", () => {
    const S = require("../lib/sddm.js"), M = require("../lib/merge.js"), { DEFAULTS } = require("../lib/defaults.js");
    const lay = L.fromLegacy({ position: "right", clock: "stacked" });
    const conf = S.userConf({}, { name: "", kind: "color" }, {}, { layout: L.encode(lay) });
    const m = /^layout="([^"]*)"$/m.exec(conf);
    assert.ok(m);
    assert.deepEqual(L.decode(m[1]), L.normalize(lay));
    const data = M.deepMerge(DEFAULTS, { sddm: { layout: lay } });
    assert.deepEqual(S.normalize(M.getPath(data, "sddm", {})).layout, lay);
    assert.equal(S.normalize(M.getPath(DEFAULTS, "sddm", {})).layout, null);
});

test("fromLegacy: big clocks bring their date line along as a date widget below them", () => {
    const l = L.fromLegacy({ position: "center", clock: "large" });
    const c = l.widgets.find(w => w.type === "clock"), d = l.widgets.find(w => w.type === "date");
    assert.ok(d && d.y > c.y && d.x === c.x);
    assert.ok(!L.fromLegacy({ position: "center", clock: "minimal" }).widgets.some(w => w.type === "date"));
});

test("userConf: the preview flag only when staged for the preview (an applied theme must log in)", () => {
    const S = require("../lib/sddm.js");
    assert.match(S.userConf({}, null, {}, { preview: true }), /^preview="true"$/m);
    assert.match(S.userConf({}, null, {}, {}), /^preview="false"$/m);
});

test("place: the scaled box stays on screen (items scale around their centre)", () => {
    assert.deepEqual(L.place({ x: 0, y: 0, scale: 2 }, 1920, 1080, 400, 200), { x: 200, y: 100 });
    assert.deepEqual(L.place({ x: 1, y: 1, scale: 2 }, 1920, 1080, 400, 200), { x: 1320, y: 780 });
    assert.deepEqual(L.place({ x: 0.5, y: 0.5, scale: 0.5 }, 1920, 1080, 400, 200), { x: 760, y: 440 });
});

test("typesKey: the widget list as a stable key (only changes when widgets come or go)", () => {
    const a = L.fromLegacy({ position: "left", clock: "large" });
    const b = JSON.parse(JSON.stringify(a)); b.widgets[0].x = 0.1;
    assert.equal(L.typesKey(a), L.typesKey(b));
    assert.notEqual(L.typesKey(a), L.typesKey(L.add(a, "text")));
    assert.deepEqual(JSON.parse(L.typesKey(a)), a.widgets.map(w => w.type));
});

test("v2: widgets have ids and options from the schema; text can repeat; old layouts migrate", () => {
    const old = { widgets: [{ type: "clock", x: 0.5, y: 0.3, scale: 1, style: "stacked" }, { type: "greeting", x: 0.5, y: 0.2 }, { type: "card", x: 0.5, y: 0.6 }] };
    const n = L.normalize(old);
    const ck = n.widgets.find(w => w.type === "clock");
    assert.equal(ck.id, "clock");
    assert.equal(ck.opts.style, "stacked");
    assert.equal(ck.opts.showDate, false);
    const t = n.widgets.find(w => w.type === "text");
    assert.ok(t, "greeting became a text widget");
    assert.match(t.opts.text, /\{user\}/);
    const s = L.normalize({ widgets: [{ id: "c", type: "card", x: 0.5, y: 0.5, opts: { width: 9999, opacity: -5, avatar: "yes", bogus: 1 } }] });
    const c = s.widgets[0].opts;
    assert.equal(c.width, 560); assert.equal(c.opacity, 0); assert.equal(c.avatar, true);
    assert.ok(!("bogus" in c));
    const clk = L.normalize({ widgets: [{ type: "clock", opts: { style: "large", size: 110 } }] }).widgets.find(w => w.type === "clock");
    assert.equal(clk.opts.style, "big");
    assert.ok(Math.abs(clk.h - 110 * 1.4 / 1080) < 1e-9);
    let l = L.add(L.add(n, "text"), "text");
    const texts = l.widgets.filter(w => w.type === "text");
    assert.equal(texts.length, 3);
    assert.equal(new Set(texts.map(w => w.id)).size, 3);
    assert.ok(L.addable(l).includes("text"));
    l = L.remove(l, texts[1].id);
    assert.equal(l.widgets.filter(w => w.type === "text").length, 2);
    l = L.setOpt(l, "clock", "seconds", true);
    assert.equal(L.find(l, "clock").opts.seconds, true);
    assert.equal(L.removable("card"), false);
    const T = require("../lib/i18n.js");
    for (const t of Object.keys(L.SCHEMA)) for (const f of L.SCHEMA[t].fields) {
        assert.ok(T.DICT[f.label], "label: " + f.label);
        for (const ch of f.choices || []) assert.ok(T.DICT[ch.label], "choice: " + ch.label);
    }
    for (const t of Object.keys(L.SCHEMA)) assert.ok(T.DICT[L.SCHEMA[t].label], "type: " + L.SCHEMA[t].label);
});

test("v2: idsKey only changes when widgets come or go; text placeholders", () => {
    const a = L.normalize(L.fromLegacy({ position: "left", clock: "large" }));
    const b = L.setOpt(a, "clock", "size", 150);
    assert.equal(L.idsKey(a), L.idsKey(b));
    assert.notEqual(L.idsKey(a), L.idsKey(L.add(a, "text")));
    assert.equal(L.fillText("Xin chào, {user}!", { user: "duc", name: "Hoàng Đức" }), "Xin chào, duc!");
    assert.equal(L.fillText("{name}", { user: "duc", name: "" }), "duc");
});

test("place: alignment anchors the box at (x, y) — left edge, centre or right edge", () => {
    const w = a => ({ x: 0.5, y: 0.5, scale: 1, opts: { align: a } });
    assert.deepEqual(L.place(w("center"), 1000, 1000, 200, 100), { x: 400, y: 450 });
    assert.deepEqual(L.place(w("left"), 1000, 1000, 200, 100), { x: 500, y: 450 });
    assert.deepEqual(L.place(w("right"), 1000, 1000, 200, 100), { x: 300, y: 450 });
    assert.deepEqual(L.place({ x: 0.5, y: 0.5, scale: 2, opts: { align: "left" } }, 1000, 1000, 200, 100), { x: 600, y: 450 });
    assert.deepEqual(L.place({ x: 1, y: 0.5, opts: { align: "left" } }, 1000, 1000, 200, 100), { x: 800, y: 450 });
});

test("fillText: {hello} is the localised greeting; the default text uses it", () => {
    assert.equal(L.fillText("{hello}, {user}", { user: "duc", hello: "Welcome" }), "Welcome, duc");
    assert.equal(L.normalize({ widgets: [{ type: "text" }] }).widgets[0].opts.text, "{hello}, {user}");
});

test("more widget types: calendar on both screens; weather and media only on the lock screen", () => {
  for (const t of ["calendar", "weather", "media", "usage", "lyrics", "visualiser"]) assert.ok(L.TYPES.includes(t), t);
  const n = L.normalize({ widgets: [{ type: "calendar", x: 0.2, y: 0.3 }, { type: "weather" }, { type: "media" }] });
  assert.deepEqual(n.widgets.map(w => w.type), ["calendar", "weather", "media", "card"]);
  for (const t of ["weather", "media", "usage", "lyrics"]) assert.equal(L.lockOnly(t), true, t);
  for (const t of ["calendar", "clock", "text", "date", "card"]) assert.equal(L.lockOnly(t), false, t);
  assert.equal(n.widgets[0].opts.nav, false);
  let r = L.resize(n, "calendar", { w: 0.3, h: 0.4 });
  assert.deepEqual([L.find(r, "calendar").w, L.find(r, "calendar").h], [0.3, 0.4]);
  r = L.resize(r, L.find(r, "card").id, { scale: 1.5 });
  assert.equal(L.find(r, "card").scale, 1.5);
  assert.ok(L.addable({ widgets: [{ id: "card-1", type: "card" }] }).includes("calendar"));
});

test("the visualiser sits in the nearest screen corner (moved or resized), like on the desktop", () => {
  let n = L.normalize({ widgets: [{ id: "v", type: "visualiser", x: 0.4, y: 0.7, w: 0.5, h: 0.2 }] });
  let v = L.find(n, "v");
  assert.deepEqual([v.x, v.y], [0.25, 0.9]);
  n = L.normalize({ widgets: [{ id: "v", type: "visualiser", x: 0.8, y: 0.1, w: 0.3, h: 0.2 }] });
  v = L.find(n, "v");
  assert.deepEqual([v.x, v.y].map(a => Math.round(a * 1000) / 1000), [0.85, 0.1]);
  assert.equal(L.cornerOf(v), "top-right");
});

test("size helpers: a desktop widget's default box; a full-width visualiser stays in its corner row", () => {
  assert.deepEqual(L.defaultBox("clock"), { w: 420 / 1920, h: 200 / 1080 });
  const n = L.resize(L.normalize({ widgets: [{ id: "v", type: "visualiser", x: 0.9, y: 0.9, w: 0.3, h: 0.2 }] }), "v", { w: 1 });
  const v = L.find(n, "v");
  assert.deepEqual([v.w, v.x, v.y], [1, 0.5, 0.9]);
});

test("resizing from the corner keeps the widget's top-left where it is drawn, like on the desktop", () => {
  const W = 1920, H = 1080;
  const tl = (l, id, w, h) => { const o = L.find(l, id); const p = L.place(o, W, H, w, h); const k = o.scale ?? 1; return [Math.round(p.x + w * (1 - k) / 2), Math.round(p.y + h * (1 - k) / 2)]; };
  let n = L.normalize({ widgets: [{ id: "calendar", type: "calendar", x: 0.5, y: 0.5, w: 0.2, h: 0.2 }] });
  let r = L.resizeFrom(n, "calendar", { w: 0.3, h: 0.4 }, { x: 768, y: 432, width: 384, height: 216 }, W, H);
  assert.deepEqual([L.find(r, "calendar").w, L.find(r, "calendar").h], [0.3, 0.4]);
  assert.deepEqual(tl(r, "calendar", 0.3 * W, 0.4 * H), [768, 432]);
  n = L.normalize({ widgets: [{ id: "card", type: "card", x: 0.5, y: 0.5, scale: 1 }] });
  r = L.resizeFrom(n, "card", { scale: 1.5 }, { x: 760, y: 390, width: 400, height: 300 }, W, H);
  assert.equal(L.find(r, "card").scale, 1.5);
  assert.deepEqual(tl(r, "card", 400, 300), [760, 390]);
  n = L.normalize({ widgets: [{ id: "date", type: "date", x: 0.1, y: 0.5, scale: 1, opts: { align: "left" } }] });
  r = L.resizeFrom(n, "date", { scale: 2 }, { x: 192, y: 520, width: 200, height: 40 }, W, H);
  assert.deepEqual(tl(r, "date", 200, 40), [192, 520]);
});

function boxes(l, W, H, sizes) {
    const lift = L.lift(l, W, H, sizes), out = {};
    for (const w of L.normalize(l).widgets) {
        const s = L.isDesk(w.type) ? { w: w.w * W, h: w.h * H } : sizes[w.type];
        if (!s) continue;
        const p = L.place(w, W, H, s.w, s.h);
        out[w.type] = { top: p.y - (lift[w.type] || 0), bottom: p.y - (lift[w.type] || 0) + s.h };
    }
    return out;
}
const SIZES = { date: { w: 260, h: 34 }, card: { w: 380, h: 310 } };

test("lift: the default date and clock never run under the login card on a short screen (audit 12 R4#16)", () => {
    for (const clock of ["large", "stacked", "minimal"])
        for (const [W, H] of [[1272, 688], [1366, 768], [1280, 720], [1920, 1080]]) {
            const b = boxes(L.normalize(L.fromLegacy({ position: "center", clock })), W, H, SIZES), at = clock + " " + W + "x" + H;
            if (b.date) assert.ok(b.date.bottom <= b.card.top, at);
            if (b.date) assert.ok(b.clock.bottom <= b.date.top + 1, at);
            assert.ok(b.clock.bottom <= b.card.top, at);
            assert.ok(b.clock.top >= 0, at);
        }
});

test("lift: nothing moves when there is room, beside the card, or once the person placed the widgets", () => {
    const zero = { clock: 0, date: 0 };
    assert.deepEqual(L.lift(L.normalize(L.fromLegacy({ position: "center", clock: "large" })), 1920, 1080, SIZES), zero);
    assert.deepEqual(L.lift(L.normalize(L.fromLegacy({ position: "left", clock: "large" })), 1272, 688, SIZES), zero);
    const own = L.normalize(L.fromLegacy({ position: "center", clock: "large" }));
    own.widgets.find(w => w.type === "date").y = 0.6;
    assert.deepEqual(L.lift(own, 1272, 688, SIZES), zero);
    assert.deepEqual(L.lift(null, 1272, 688, {}), zero);
});

test("the lock screen and the SDDM theme both place the clock, date and card through lift", () => {
    const fs = require("node:fs"), path = require("node:path");
    for (const f of ["modules/lock/LockSurface.qml", "sddm/hoangducdt/Main.qml"]) assert.match(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), /LL\.lift\(/, f);
});
