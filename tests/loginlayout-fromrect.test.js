const test = require("node:test");
const assert = require("node:assert/strict");
const LL = require("../sddm/hoangducdt/layout.js");
const E = require("../lib/widgetedit.js");

const SW = 1920, SH = 1080;
const base = () => LL.normalize({ widgets: [
    { id: "clock", type: "clock", x: 0.3, y: 0.3, w: 0.2, h: 0.2, opts: {} },
    { id: "date", type: "date", x: 0.5, y: 0.4, scale: 1, opts: { align: "left" } },
    { id: "card", type: "card", x: 0.5, y: 0.6, scale: 1, opts: {} },
    { id: "text1", type: "text", x: 0.5, y: 0.2, w: 0.2, h: 0.1, opts: { align: "right" } }] });
// the box the lock screen draws for a widget (place + scale around the centre)
function drawn(l, id, w, h) {
    const wd = LL.find(l, id), k = wd.scale ?? 1;
    const p = LL.place(wd, SW, SH, w, h);
    return { x: p.x + w / 2 - w * k / 2, y: p.y + h / 2 - h * k / 2, w: w * k, h: h * k };
}
const near = (a, b, msg) => { for (const k of ["x", "y", "w", "h"]) assert.ok(Math.abs(a[k] - b[k]) <= 0.5, `${msg} ${k}: ${a[k]} vs ${b[k]}`); };

test("fromRect: a desktop widget lands exactly on the rect (any align)", () => {
    for (const id of ["clock", "text1"]) {
        const r = { x: 104, y: 56, w: 424, h: 200 };
        const n = LL.fromRect(base(), id, r, { x: 0, y: 0, w: 1, h: 1 }, SW, SH);
        const wd = LL.find(n, id);
        near(drawn(n, id, wd.w * SW, wd.h * SH), r, id);
    }
});

test("fromRect: a scaled widget gets the scale of the new width, top-left on the rect", () => {
    const l = base(), box = { x: 770, y: 400, w: 380, h: 300 };
    const r = E.finish(E.resize(box, 190, 0, 48, true), SW, SH, { grid: 8, aspect: true });
    const n = LL.fromRect(l, "card", r, box, SW, SH);
    assert.ok(Math.abs(LL.find(n, "card").scale - r.w / 380) < 1e-9);
    near(drawn(n, "card", 380, 300), r, "card");
});

test("fromRect: align left keeps the left edge (date)", () => {
    const box = { x: 960, y: 420, w: 200, h: 40 };
    const r = { x: 400, y: 200, w: 200, h: 40 };
    const n = LL.fromRect(base(), "date", r, box, SW, SH);
    assert.equal(LL.find(n, "date").x, 400 / SW);
    near(drawn(n, "date", 200, 40), r, "date");
});

test("fromRect: the scale stays in 0.5–2.5 and the top-left stays put", () => {
    const box = { x: 100, y: 100, w: 380, h: 300 };
    const n = LL.fromRect(base(), "card", { x: 100, y: 100, w: 3800, h: 3000 }, box, SW, SH);
    assert.equal(LL.find(n, "card").scale, 2.5);
    const d = drawn(n, "card", 380, 300);
    assert.ok(d.w === 950 && d.h === 750);
});

test("fromRect: unknown id, bad box or screen → the layout unchanged", () => {
    const l = base();
    assert.deepEqual(LL.fromRect(l, "nope", { x: 1, y: 1, w: 9, h: 9 }, { x: 0, y: 0, w: 9, h: 9 }, SW, SH), l);
    assert.deepEqual(LL.fromRect(l, "card", { x: 1, y: 1, w: 9, h: 9 }, null, SW, SH), l);
    assert.deepEqual(LL.fromRect(l, "card", { x: 1, y: 1, w: 9, h: 9 }, { x: 0, y: 0, w: 9, h: 9 }, 0, 0), l);
});

test("fromRect keeps the format the login screen reads (encode / decode)", () => {
    const n = LL.fromRect(base(), "clock", { x: 104, y: 56, w: 424, h: 200 }, { x: 0, y: 0, w: 1, h: 1 }, SW, SH);
    assert.deepEqual(LL.decode(LL.encode(n)), n);
    for (const w of n.widgets) assert.deepEqual(Object.keys(w).sort(), LL.isDesk(w.type) ? ["h", "id", "opts", "type", "w", "x", "y"] : ["id", "opts", "scale", "type", "x", "y"]);
});
