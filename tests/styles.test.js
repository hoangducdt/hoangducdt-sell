const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../lib/styles.js");

function keyShape(o) {
  if (o === null || typeof o !== "object" || Array.isArray(o)) return typeof o;
  const r = {};
  for (const k of Object.keys(o).sort()) r[k] = keyShape(o[k]);
  return r;
}

test("unknown style falls back to the default (floating)", () => {
  assert.deepEqual(S.resolve("nope"), S.resolve("floating"));
  assert.deepEqual(S.resolve(undefined), S.resolve("floating"));
});

test("framed preset carries the base token values", () => {
  const c = S.resolve("framed");
  assert.deepEqual(c.rounding, { small: 8, normal: 12, large: 16, extraLarge: 28, full: 1000 });
  assert.deepEqual(c.font.size, { small: 11, normal: 13, larger: 15, large: 18, extraLarge: 28 });
  assert.equal(c.anim.durations.expressiveDefaultSpatial, 500);
  assert.equal(c.anim.durations.expressiveFastSpatial, 350);
  assert.equal(c.anim.durations.expressiveDefaultEffects, 200);
  assert.deepEqual(c.anim.curves.expressiveDefaultSpatial, [0.38, 1.21, 0.22, 1, 1, 1]);
  assert.deepEqual(c.anim.curves.standard, [0.2, 0, 0, 1, 1, 1]);
});

test("every preset has exactly the base key shape", () => {
  const shape = keyShape(S.resolve("framed"));
  for (const name of S.names()) assert.deepEqual(keyShape(S.resolve(name)), shape, name);
  assert.deepEqual(S.names(), ["floating", "framed", "flat", "glass", "compact", "edge"]);
});

test("edge style: separate pills attached to the bar edge, no gap, no frame", () => {
  const e = S.resolve("edge");
  assert.equal(e.bar.attached, true);
  assert.equal(e.bar.floating, false);
  assert.equal(e.bar.margin, 0);
  assert.equal(e.bar.separatePills, true);
  assert.equal(e.frame.enabled, false);
  for (const n of ["floating", "framed", "flat", "glass", "compact"]) assert.equal(S.resolve(n).bar.attached, false, n);
  assert.equal(S.label("edge"), "Dính mép");
});

test("resolve returns independent copies", () => {
  const a = S.resolve("framed");
  a.rounding.small = 99;
  assert.equal(S.resolve("framed").rounding.small, 8);
});

test("only framed draws the screen frame; floating is separate translucent pills", () => {
  const S2 = require("../lib/styles.js");
  assert.equal(S2.resolve("framed").frame.enabled, true);
  for (const n of ["floating", "flat", "glass", "compact"]) assert.equal(S2.resolve(n).frame.enabled, false, n);
  const s = S2.resolve("floating");
  assert.equal(s.bar.floating, true);
  assert.equal(s.bar.separatePills, true);
  assert.equal(s.transparency.enabled, true);
});


test("scaled multiplies sizes (not opacities, flags or full rounding) and clamps the factor", () => {
    const s = S.scaled(S.resolve("floating"), 1.25);
    const b = S.resolve("floating");
    assert.equal(s.bar.height, Math.round(b.bar.height * 1.25));
    assert.equal(s.bar.iconSize, Math.round(b.bar.iconSize * 1.25));
    assert.equal(s.spacing.normal, Math.round(b.spacing.normal * 1.25));
    assert.equal(s.font.size.normal, Math.round(b.font.size.normal * 1.25));
    assert.equal(s.rounding.full, b.rounding.full);
    assert.equal(s.transparency.base, b.transparency.base);
    assert.equal(s.bar.floating, b.bar.floating);
    assert.deepEqual(s.anim, b.anim);
    assert.deepEqual(S.scaled(b, 1), b);
    assert.equal(S.scaled(b, 9).bar.height, Math.round(b.bar.height * 2));
    assert.equal(S.scaled(b, 0.1).bar.height, Math.round(b.bar.height * 0.75));
});

test("withBar: user bar thickness / icon size override the style, clamped; null keeps the style", () => {
  const base = S.resolve("floating");
  assert.deepEqual(S.withBar(base, null), base);
  assert.deepEqual(S.withBar(base, { height: null, iconSize: undefined }), base);
  const o = S.withBar(base, { height: 40, iconSize: 20 });
  assert.equal(o.bar.height, 40);
  assert.equal(o.bar.iconSize, 20);
  assert.equal(base.bar.height, 28);            // input untouched
  assert.equal(S.withBar(base, { height: 5 }).bar.height, 20);
  assert.equal(S.withBar(base, { height: 500 }).bar.height, 72);
  assert.equal(S.withBar(base, { iconSize: 1 }).bar.iconSize, 10);
  assert.equal(S.withBar(base, { iconSize: 99 }).bar.iconSize, 32);
  assert.equal(S.withBar(base, { height: "x" }).bar.height, 28);
  // scaling still applies on top of the override
  assert.equal(S.scaled(S.withBar(base, { height: 40 }), 1.5).bar.height, 60);
});

// 4.7 LOW: performance mode speeds animations up (× 0.5) but never slows down a faster choice
test("animScale: performance caps it at 0.5, a smaller choice stays", () => {
    const S = require("../lib/styles.js");
    assert.equal(S.animScale(1.0, false), 1.0);
    assert.equal(S.animScale(1.0, true), 0.5);
    assert.equal(S.animScale(0.2, true), 0.2);
    assert.equal(S.animScale(0, true), 0);
    assert.equal(S.animScale(undefined, false), 1.0);
});

// 6.85: interface density — spacing and padding only (sizes, fonts, roundings untouched)
test("withDensity: compact × 0.7, spacious × 1.35, normal / unknown unchanged; never below 1 px", () => {
    const st = S.resolve(S.names()[0]);
    const c = S.withDensity(st, "compact"), w = S.withDensity(st, "spacious");
    assert.equal(c.spacing.normal, Math.max(1, Math.round(st.spacing.normal * 0.7)));
    assert.equal(w.padding.large, Math.round(st.padding.large * 1.35));
    assert.deepEqual(c.font, st.font);
    assert.deepEqual(c.rounding, st.rounding);
    assert.deepEqual(S.withDensity(st, "normal"), st);
    assert.deepEqual(S.withDensity(st, "bogus"), st);
    assert.deepEqual(S.DENSITIES, ["compact", "normal", "spacious"]);
    assert.ok(Object.values(S.withDensity({ spacing: { a: 1 }, padding: { b: 1 } }, "compact").spacing).every(v => v >= 1));
});
