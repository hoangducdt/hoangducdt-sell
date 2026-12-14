const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../lib/segments.js");

test("seven-segment maps for digits", () => {
    assert.equal(S.segments("8"), "abcdefg");
    assert.equal(S.segments("1"), "bc");
    assert.equal(S.segments("0"), "abcdef");
    assert.equal(S.segments("7"), "abc");
    assert.equal(S.segments("x"), "");
});

test("wavePoints: mirrored, smoothed, bounded", () => {
    const pts = S.wavePoints([0, 1, 0.5, 2, -1], 100, 20, 0.1);
    assert.equal(pts.length, 5);
    assert.equal(pts[0].x, 0);
    assert.equal(pts[4].x, 100);
    for (const p of pts) assert.ok(p.h >= 0.1 * 10 - 1e-9 && p.h <= 10 + 1e-9);
    assert.deepEqual(S.wavePoints([], 100, 20, 0).length, 0);
});

test("downsample averages groups to n bands", () => {
    assert.deepEqual(S.downsample([1, 1, 0, 0], 2), [1, 0]);
    assert.deepEqual(S.downsample([0.2, 0.4, 0.6], 3), [0.2, 0.4, 0.6]);
    assert.equal(S.downsample([1, 2, 3, 4, 5, 6, 7], 3).length, 3);
    assert.deepEqual(S.downsample([], 4), []);
});

test("smoothTowards: exponential approach, snaps when close, resizes", () => {
    const out = S.smoothTowards([0, 1], [1, 0], 60, 60);
    const a = 1 - Math.exp(-1);
    assert.ok(Math.abs(out[0] - a) < 1e-9);
    assert.ok(Math.abs(out[1] - (1 - a)) < 1e-9);
    assert.deepEqual(S.smoothTowards([0.5], [0.501], 16, 60), [0.501]);
    assert.equal(S.smoothTowards([], [0.3, 0.4], 16, 60).length, 2);
    assert.deepEqual(S.smoothTowards([0.2], [0.9], 16, 0), [0.9]);
});

test("downsample peak mode keeps the loudest band of each group", () => {
    assert.deepEqual(S.downsample([0.1, 0.9, 0.2, 0.3], 2, true), [0.9, 0.3]);
});

test("layout: seven segments inside the cell, positive sizes, no overlaps, even at bar sizes", () => {

  for (const h of [10, 12, 14, 16, 20, 28, 40]) {
    const t = S.thickness(h), w = S.digitWidth(h);
    assert.ok(t >= 1.5 && t <= h / 5, `t ${t} for h ${h}`);
    const segs = S.layout(w, h, t);
    assert.deepEqual(segs.map(s => s.k).sort(), ["a", "b", "c", "d", "e", "f", "g"]);
    for (const s of segs) {
      assert.ok(s.w > 0 && s.h > 0, `${s.k} empty at h ${h}`);
      assert.ok(s.x >= 0 && s.y >= 0 && s.x + s.w <= w + 1e-9 && s.y + s.h <= h + 1e-9, `${s.k} outside at h ${h}`);
      // vertical segments long enough to read (at least as long as thick)
      if ("bcef".includes(s.k)) assert.ok(s.h >= t, `${s.k} too short at h ${h}`);
    }
    for (const a of segs) for (const b of segs) {
      if (a === b) continue;
      const ix = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), iy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      assert.ok(!(ix > 0.01 && iy > 0.01), `${a.k}/${b.k} overlap at h ${h}`);
    }
  }
});

test("visBands: never more bars than ~6 px each can show (audit R5#4)", () => {
    const S = require("../lib/segments.js");
    assert.equal(S.visBands(0, 220, 600), 100);      // all cava bands asked, 600 px wide → 100
    assert.equal(S.visBands(0, 80, 2560), 0);         // fewer than the room: all of them (0 = no grouping)
    assert.equal(S.visBands(48, 220, 200), 33);       // a grouping asked for, still capped
    assert.equal(S.visBands(48, 220, 1000), 48);
    assert.equal(S.visBands(0, 220, 10), 8);          // at least 8
});

// 5.40: the visualiser redraws at most `fps` times a second (cava sends 30): every redraw of a
// screen-wide canvas is a texture upload + a recomposition of the screen
test("segments: paced lets a frame through once 1/fps has gone by (0 = every frame)", () => {
    let st = { acc: 0 };
    const seq = [];
    for (let i = 0; i < 6; i++) { const r = S.paced(st, 16.7, 30); st = r; seq.push(r.due); }
    assert.deepEqual(seq, [false, true, false, true, false, true]);
    assert.equal(S.paced({ acc: 0 }, 16.7, 0).due, true);
    // the time since the last drawn frame is handed over (smoothing steps by it)
    const r = S.paced({ acc: 16.7 }, 16.7, 30);
    assert.ok(Math.abs(r.dt - 33.4) < 1e-9);
    assert.equal(r.acc, 0);
});

// audit 7 R5 (noted): while something plays silence, every cava line made a new (all-zero) target and woke
// the bars' FrameAnimation 30×/s although nothing moved — a target equal to what is drawn keeps it asleep
test("sameValues: a new array with the same numbers is no change; Visualiser wakes only on a real change", () => {
    const S = require("../lib/segments.js");
    assert.equal(S.sameValues([0, 0, 0], [0, 0, 0]), true);
    assert.equal(S.sameValues([0, 0.1], [0, 0]), false);
    assert.equal(S.sameValues([0, 0], [0, 0, 0]), false);
    assert.equal(S.sameValues([], []), true);
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "components/Visualiser.qml"), "utf8");
    assert.match(src, /onTargetChanged: if \(!S\.sameValues\(target, display\)\) settled = false/);
});
