// 6.135.1: crosshair codes ↔ style, the rectangles drawn (lib/crosshair.js)
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../lib/crosshair.js");

test("parse: the empty / default codes are the default style", () => {
    assert.deepEqual(C.parse("0"), C.DEFAULT);
    assert.deepEqual(C.parse("0;P"), C.DEFAULT);
    assert.deepEqual(C.parse("  0;P  "), C.DEFAULT);
});

test("parse: colour by index, and a custom colour (c;8;u;RRGGBBAA)", () => {
    assert.equal(C.parse("0;P;c;1").color, "#00ff00");
    assert.equal(C.parse("0;P;c;5").color, "#00ffff");
    assert.equal(C.parse("0;P;c;8;u;FF8800FF").color, "#ff8800");
    assert.equal(C.parse("0;P;c;8;u;zz").color, C.DEFAULT.color);   // a bad custom colour: the default
});

test("parse: outlines, centre dot, inner / outer lines", () => {
    const s = C.parse("0;P;h;0;d;1;z;3;a;0.5;0t;1;0l;4;0o;2;0a;1;1b;0");
    assert.equal(s.outline, false);
    assert.equal(s.dot, true); assert.equal(s.dotThickness, 3); assert.equal(s.dotOpacity, 0.5);
    assert.deepEqual([s.inner.thickness, s.inner.length, s.inner.offset, s.inner.opacity], [1, 4, 2, 1]);
    assert.equal(s.outer.show, false);
    assert.equal(s.inner.vlength, 4);   // not split: the vertical arms are as long as the horizontal ones
});

test("parse: separate vertical length (0g;1;0v;N)", () => {
    const s = C.parse("0;P;0l;5;0g;1;0v;9");
    assert.equal(s.inner.split, true);
    assert.equal(s.inner.length, 5);
    assert.equal(s.inner.vlength, 9);
});

test("parse: only the primary profile counts; unknown keys are skipped; values are clamped", () => {
    const s = C.parse("0;s;1;P;c;7;f;0;0m;1;A;c;1;0l;20;S;c;2");
    assert.equal(s.color, "#ff0000");          // P's colour, not A's or S's
    assert.equal(s.inner.length, C.DEFAULT.inner.length);
    assert.equal(C.parse("0;P;0l;999").inner.length, 20);
    assert.equal(C.parse("0;P;0a;7").inner.opacity, 1);
});

test("parse: broken codes → null", () => {
    for (const bad of ["", "hello", "0;P;c", "0;P;0l;abc", "0;P;c;1;;", null, undefined, 42])
        assert.equal(C.parse(bad), null, String(bad));
});

test("encode: only what differs from the default; parse(encode(s)) is s", () => {
    assert.equal(C.encode(C.DEFAULT), "0;P");
    const codes = ["0;P;c;1;h;0;d;1;z;3;0l;4;0o;2;1b;0", "0;P;c;8;u;FF8800FF;0g;1;0l;5;0v;9", "0;P;0b;0;1b;0;d;1"];
    for (const code of codes) {
        const s = C.parse(code);
        assert.deepEqual(C.parse(C.encode(s)), s, code);
    }
    assert.match(C.encode(C.parse("0;P;c;8;u;FF8800FF")), /c;8;u;FF8800FF/);
});

test("rects: arms mirror each other about the centre; outlines come first, around each part", () => {
    const s = C.parse("0;P;d;1;z;2;0t;2;0l;6;0o;3;1b;0");
    const r = C.rects(s);
    const fills = r.filter(x => !x.outline), lines = r.filter(x => x.outline);
    assert.equal(fills.length, 5);   // 4 inner arms + the dot
    assert.equal(lines.length, 5);
    assert.ok(r.findIndex(x => !x.outline) > r.findIndex(x => x.outline) && r.slice(0, 5).every(x => x.outline));
    const right = fills.find(x => x.x > 0 && x.w > x.h), left = fills.find(x => x.x < 0 && x.w > x.h);
    assert.equal(right.x, 3); assert.equal(-(left.x + left.w), 3);
    const down = fills.find(x => x.y > 0 && x.h > x.w), up = fills.find(x => x.y < 0 && x.h > x.w);
    assert.equal(down.y, 3); assert.equal(-(up.y + up.h), 3);
    const o = lines[0], f = fills[0];
    assert.deepEqual([o.x, o.y, o.w, o.h], [f.x - s.outlineThickness, f.y - s.outlineThickness, f.w + 2 * s.outlineThickness, f.h + 2 * s.outlineThickness]);
    assert.equal(C.rects(C.parse("0;P;h;0")).some(x => x.outline), false);
    assert.equal(C.rects(C.parse("0;P;0b;0;1b;0")).length, 0);
});

test("extent: half the window side that holds every rectangle", () => {
    const s = C.parse("0;P;0l;6;0o;3;1b;0");   // arms reach 9, outline 1 more
    assert.equal(C.extent(s), 10);
    assert.equal(C.extent(C.parse("0;P;0b;0;1b;0")), 1);
});

test("shown: on, and (not auto, or a game running)", () => {
    assert.equal(C.shown({}, false), false);
    assert.equal(C.shown({ enabled: true }, false), true);
    assert.equal(C.shown({ enabled: true, auto: true }, false), false);
    assert.equal(C.shown({ enabled: true, auto: true }, true), true);
    assert.equal(C.shown({ enabled: false, auto: true }, true), false);
});
