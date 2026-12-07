const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../lib/edgeshape.js");

test("free panel: four convex corners", () => {
  const p = E.path(100, 50, 10, {});
  assert.equal((p.match(/A/g) || []).length, 4);
  assert.match(p, /^M 10 0 /);
  assert.ok(p.trim().endsWith("Z"));
  assert.ok(!p.includes("-10"));
});

test("top-attached panel: concave ears outside the box on the top edge", () => {
  const p = E.path(100, 50, 10, { top: true });
  assert.match(p, /^M -10 0 /);          // left ear starts outside
  assert.match(p, /L 110 0 A 10 10 0 0 0 100 10/); // right ear
  assert.match(p, /A 10 10 0 0 1 90 50/); // convex bottom-right
});

test("corner panel (top+right): square top-right, ears on the other ends", () => {
  const p = E.path(100, 50, 10, { top: true, right: true });
  assert.match(p, /L 100 0 /);            // square corner
  assert.match(p, /L 100 60 A 10 10 0 0 0 90 50/); // ear down the right edge
  assert.match(p, /^M -10 0 /);           // ear along the top edge
});

test("radius is clamped to half the smallest side", () => {
  const p = E.path(30, 20, 50, {});
  assert.match(p, /A 10 10/);
});

test("frame path draws outer rect and rounded inner hole", () => {
  const p = E.frame(1000, 600, { top: 40, right: 8, bottom: 8, left: 8 }, 20);
  assert.match(p, /^M 0 0 L 1000 0 L 1000 600 L 0 600 Z/);
  assert.match(p, /M 28 40 /);
  assert.equal((p.match(/A/g) || []).length, 4);
});

test("screenInsets: framed screens keep insets, others get zero", () => {
    const ins = { top: 40, bottom: 8, left: 8, right: 8 };
    assert.deepEqual(E.screenInsets(ins, [], "DP-1"), ins);
    assert.deepEqual(E.screenInsets(ins, ["DP-1"], "DP-1"), ins);
    assert.deepEqual(E.screenInsets(ins, ["DP-1"], "DP-3"), { top: 0, bottom: 0, left: 0, right: 0 });
    assert.deepEqual(E.screenInsets(ins, null, "DP-3"), ins);
    assert.deepEqual(E.screenInsets(ins, ["DP-1"], ""), ins); // unknown screen: keep frame insets
});

test("frame without side/bottom border: only corners under the bar are rounded", () => {
    const p = E.frame(1000, 600, { top: 40, right: 0, bottom: 0, left: 0 }, 20);
    const arcs = (p.match(/A /g) || []).length;
    assert.equal(arcs, 2);                 // two corners under the top bar
    assert.ok(p.includes("L 1000 600"));  // bottom-right corner is square
    assert.ok(p.includes("L 0 600"));     // bottom-left corner is square
});

test("screenInsets / screenAllowed accept a single screen name string", () => {
    const ins = { top: 40, bottom: 0, left: 0, right: 0 };
    assert.deepEqual(E.screenInsets(ins, "DP-1", "DP-3"), { top: 0, bottom: 0, left: 0, right: 0 });
    assert.deepEqual(E.screenInsets(ins, "DP-1", "DP-1"), ins);
    assert.equal(E.screenAllowed("DP-1", "DP-1"), true);
    assert.equal(E.screenAllowed("DP-1", "P-1"), false);
    assert.equal(E.screenAllowed([], "X"), true);
});

test("skylineProfile: union of top-attached spans, max depth, gaps split components", () => {
    const p = E.skylineProfile([{ x0: 100, x1: 300, d: 40 }, { x0: 200, x1: 400, d: 200 }, { x0: 600, x1: 700, d: 40 }]);
    assert.deepEqual(p, [
        [{ x0: 100, x1: 200, d: 40 }, { x0: 200, x1: 400, d: 200 }],
        [{ x0: 600, x1: 700, d: 40 }]
    ]);
    assert.deepEqual(E.skylineProfile([]), []);
    assert.deepEqual(E.skylineProfile([{ x0: 5, x1: 5, d: 10 }, { x0: 0, x1: 10, d: 0 }]), []);
});

test("skylinePath: ears flare along the top edge, steps are rounded, one subpath per component", () => {
    const W = 1000, H = 600;
    const p = E.skylinePath([{ x0: 100, x1: 300, d: 40 }, { x0: 200, x1: 400, d: 200 }, { x0: 600, x1: 700, d: 40 }], W, H, 20);
    assert.equal((p.match(/M /g) || []).length, 2);
    assert.ok(p.startsWith("M 80 0"));             // left ear starts beyond x=100 on the top edge
    assert.ok(p.includes("Q 400 0 420 0"));          // right ear of the first component flares to x=420
    assert.ok(p.includes("Q 200 40"));               // concave fillet at the depth step
    assert.ok(!/NaN/.test(p));
});

test("skylinePath: attached to the right screen edge → no ear past the edge, flare down the edge", () => {
    const p = E.skylinePath([{ x0: 600, x1: 1000, d: 300 }], 1000, 600, 20);
    assert.ok(p.includes("Q 1000 300 1000 320"));   // flare along the right edge below the panel
    assert.ok(!p.includes("1020"));
});

test("skylinePath: full-height panel flares along the bottom edge", () => {
    const p = E.skylinePath([{ x0: 0, x1: 400, d: 600 }], 1000, 600, 20);
    assert.ok(p.includes("L 420 600 Q 400 600 400 580"));
});

test("barEdge: unknown positions fall back to top; left/right are vertical", () => {
  assert.equal(E.barEdge("left"), "left");
  assert.equal(E.barEdge("right"), "right");
  assert.equal(E.barEdge("bottom"), "bottom");
  assert.equal(E.barEdge("nope"), "top");
  assert.equal(E.barEdge(undefined), "top");
});

test("barInsets: the band goes on the bar's edge, the frame border on the others", () => {
  assert.deepEqual(E.barInsets("top", 36, 0), { top: 36, bottom: 0, left: 0, right: 0 });
  assert.deepEqual(E.barInsets("bottom", 36, 4), { top: 4, bottom: 36, left: 4, right: 4 });
  assert.deepEqual(E.barInsets("left", 40, 4), { top: 4, bottom: 4, left: 40, right: 4 });
  assert.deepEqual(E.barInsets("right", 40, 0), { top: 0, bottom: 0, left: 0, right: 40 });
  assert.deepEqual(E.barInsets("bogus", 30, 0), { top: 30, bottom: 0, left: 0, right: 0 });
});

test("blurPieces: panel corners square where attached, ears match path()'s concave arcs", () => {
  // bottom-attached (launcher): bottom corners square, ears flare left/right along the bottom
  let b = E.blurPieces(200, 100, 20, { bottom: true });
  assert.deepEqual(b.radii, { tl: 20, tr: 20, br: 0, bl: 0 });
  assert.deepEqual(b.ears, [
    { x: 200, y: 80, w: 20, h: 20, cx: 220, cy: 80 },   // BR "h": rect [w,w+r]×[h-r,h], circle at (w+r, h-r)
    { x: -20, y: 80, w: 20, h: 20, cx: -20, cy: 80 }    // BL "h"
  ]);
  // the ear rect touches the path's arc endpoints
  const p = E.path(200, 100, 20, { bottom: true });
  assert.match(p, /L 200 80 A 20 20 0 0 0 220 100/);
  // top+left corner panel (AI): TL square, TR "h" ear to the right, BL "v" ear below
  b = E.blurPieces(300, 400, 20, { top: true, left: true });
  assert.deepEqual(b.radii, { tl: 0, tr: 0, br: 20, bl: 0 });
  assert.deepEqual(b.ears, [
    { x: 300, y: 0, w: 20, h: 20, cx: 320, cy: 20 },
    { x: 0, y: 400, w: 20, h: 20, cx: 20, cy: 420 }
  ]);
  // free panel: four round corners, no ears; radius clamped to half the size
  b = E.blurPieces(30, 30, 40, {});
  assert.deepEqual(b.radii, { tl: 15, tr: 15, br: 15, bl: 15 });
  assert.deepEqual(b.ears, []);
  // top+left+bottom (AI full height): left corners square, ears to the right top and bottom
  b = E.blurPieces(300, 800, 20, { top: true, left: true, bottom: true });
  assert.deepEqual(b.radii, { tl: 0, tr: 0, br: 0, bl: 0 });
  assert.equal(b.ears.length, 2);
});

test("allowedScreens: the chosen screens, or every screen when none of them is connected (audit R3#8)", () => {
    assert.deepEqual(E.allowedScreens(["DP-1"], ["DP-1", "eDP-1"]), ["DP-1"]);
    assert.deepEqual(E.allowedScreens(["DP-1"], ["eDP-1"]), ["eDP-1"]);       // unplugged: never no bar at all
    assert.deepEqual(E.allowedScreens([], ["eDP-1", "DP-2"]), ["eDP-1", "DP-2"]);
});

// 4.7.9.4: the dock's reserved space rode on the bar's per-screen windows, so a screen left out of
// bar.screens reserved nothing for its dock (windows went under it).
test("reserve: windows on every screen with a bar or a dock; each part only where it is shown", () => {
    assert.deepEqual(E.reserveScreens(["DP-1"], ["DP-3"], ["DP-1", "DP-3", "HDMI-A-1"]), ["DP-1", "DP-3"]);
    assert.deepEqual(E.reserveScreens(["DP-1", "DP-3"], [], ["DP-3", "DP-1"]), ["DP-3", "DP-1"]);
    const base = { edge: "bottom", barEdge: "top", insets: { top: 40, bottom: 8, left: 8, right: 8 },
                   barAutoHidden: false, dockEdge: "bottom", dockReserve: 70 };
    assert.equal(E.edgeZone(Object.assign({}, base, { onBar: true, onDock: true })), 78);
    assert.equal(E.edgeZone(Object.assign({}, base, { onBar: false, onDock: true })), 70, "dock without the bar");
    assert.equal(E.edgeZone(Object.assign({}, base, { onBar: true, onDock: false })), 8);
    assert.equal(E.edgeZone(Object.assign({}, base, { onBar: false, onDock: false })), 0);
    const top = Object.assign({}, base, { edge: "top", onBar: true, onDock: true });
    assert.equal(E.edgeZone(top), 40);
    assert.equal(E.edgeZone(Object.assign({}, top, { barAutoHidden: true })), 0, "an auto-hidden bar reserves nothing on its edge");
});

// 3.18.4.1: the insets of one screen from its own bar edge / bar size (one pure formula)
test("bandInsets: bar band on its edge, frame border elsewhere; floating bar adds its margins", () => {
    const bar = { height: 36, floating: false, margin: 6 };
    assert.deepEqual(E.bandInsets({ edge: "left", frameOn: true, frameThickness: 8, barOn: true, bar }), { top: 8, bottom: 8, left: 36, right: 8 });
    assert.deepEqual(E.bandInsets({ edge: "top", frameOn: false, frameThickness: 8, barOn: true, bar: Object.assign({}, bar, { floating: true }) }),
                     { top: 48, bottom: 0, left: 0, right: 0 });
    assert.deepEqual(E.bandInsets({ edge: "top", frameOn: true, frameThickness: 8, barOn: false, bar }), { top: 8, bottom: 8, left: 8, right: 8 });
});

test("panelPlace: bar panels sit on the screen's bar edge (top bar unchanged, vertical bars slide out of the bar)", () => {
  // top bar: as before (system panel top-right sliding from the right, network from the top…)
  assert.deepEqual(E.panelPlace("top", "end", false), { edges: ["top", "right"], from: "right" });
  assert.deepEqual(E.panelPlace("top", "end", true), { edges: ["top", "right"], from: "top" });
  assert.deepEqual(E.panelPlace("top", "start", false), { edges: ["top", "left"], from: "left" });
  assert.deepEqual(E.panelPlace("top", "center", true), { edges: ["top"], from: "top" });
  // bottom bar: same corners, on the bottom
  assert.deepEqual(E.panelPlace("bottom", "end", false), { edges: ["bottom", "right"], from: "right" });
  // vertical bar: its end is the bottom, its start the top; out of the bar
  assert.deepEqual(E.panelPlace("left", "end", false), { edges: ["left", "bottom"], from: "left" });
  assert.deepEqual(E.panelPlace("right", "start", false), { edges: ["right", "top"], from: "right" });
  assert.deepEqual(E.panelPlace("left", "center", true), { edges: ["left"], from: "left" });
  // unknown edge → top
  assert.deepEqual(E.panelPlace("", "end", false), { edges: ["top", "right"], from: "right" });
});

// 5.36: a bar panel whose content reaches (nearly) the far screen edge attaches to it too
test("edgeshape: fillPlace attaches a tall panel to the opposite edge, full height", () => {
    const place = { edges: ["top", "right"], from: "right" };
    // short content: unchanged, its own height
    assert.deepEqual(E.fillPlace(place, 500, 1040, 40), { edges: ["top", "right"], from: "right", height: 500, full: false });
    // within `gap` of the bottom (or more): attached to the bottom, full height
    assert.deepEqual(E.fillPlace(place, 1001, 1040, 40), { edges: ["top", "right", "bottom"], from: "right", height: 1040, full: true });
    assert.deepEqual(E.fillPlace(place, 3000, 1040, 40).height, 1040);
    // a bottom bar's panel attaches to the top; a left bar's to the right
    assert.deepEqual(E.fillPlace({ edges: ["bottom"], from: "bottom" }, 2000, 900, 40).edges, ["bottom", "top"]);
    assert.deepEqual(E.fillPlace({ edges: ["left", "bottom"], from: "left" }, 2000, 900, 40).edges, ["left", "bottom", "top"]);
});

test("reservedEdges: only the edges that reserve space get a reservation window (8 windows before, 1–2 needed) (audit 3 R5#2)", () => {
    const E = require("../lib/edgeshape.js");
    const o = { barEdge: "top", insets: { top: 40, bottom: 0, left: 0, right: 0 }, onBar: true, onDock: true, barAutoHidden: false, dockEdge: "bottom", dockReserve: 60 };
    assert.deepEqual(E.reservedEdges(o), ["top", "bottom"]);
    assert.deepEqual(E.reservedEdges(Object.assign({}, o, { onDock: false })), ["top"]);
    assert.deepEqual(E.reservedEdges(Object.assign({}, o, { barAutoHidden: true, onDock: false })), []);
});

// skylineBlur vs the drawn skylinePath, point by point (user report 2026-12-06: a drawer merged with
// the bar blurred past its rounded corners and left its ears sharp — "two parts")
function pathPolys(d) {
    const t = d.split(/\s+/), polys = [];
    let cur = null, i = 0, last = null;
    while (i < t.length) {
        const c = t[i++];
        if (c === "M") { cur = []; polys.push(cur); last = { x: +t[i++], y: +t[i++] }; cur.push(last); }
        else if (c === "L") { last = { x: +t[i++], y: +t[i++] }; cur.push(last); }
        else if (c === "Q") {
            const q = { x: +t[i++], y: +t[i++] }, e = { x: +t[i++], y: +t[i++] }, s = last;
            for (let k = 1; k <= 16; k++) { const u = k / 16; cur.push({ x: (1 - u) * (1 - u) * s.x + 2 * u * (1 - u) * q.x + u * u * e.x, y: (1 - u) * (1 - u) * s.y + 2 * u * (1 - u) * q.y + u * u * e.y }); }
            last = e;
        }
    }
    return polys;
}
function inPolys(polys, x, y) {
    let inside = false;
    for (const p of polys) for (let a = 0, b = p.length - 1; a < p.length; b = a++)
        if ((p[a].y > y) !== (p[b].y > y) && x < (p[b].x - p[a].x) * (y - p[a].y) / (p[b].y - p[a].y) + p[a].x) inside = !inside;
    return inside;
}
function inShape(sh, x, y) {
    if (sh.shape === "ellipse") { const rx = sh.w / 2, ry = sh.h / 2; return ((x - sh.x - rx) / rx) ** 2 + ((y - sh.y - ry) / ry) ** 2 <= 1; }
    return x >= sh.x && x <= sh.x + sh.w && y >= sh.y && y <= sh.y + sh.h;
}
function inPieces(pieces, x, y) {
    let v = false;
    for (const p of pieces) {
        let m = inShape(p, x, y);
        if (p.child) m = p.child.op === "and" ? m && inShape(p.child, x, y) : m && !inShape(p.child, x, y);
        v = p.op === "sub" ? v && !m : v || m;
    }
    return v;
}
function distToPath(polys, x, y) {
    let best = Infinity;
    for (const p of polys) for (let a = 0, b = p.length - 1; a < p.length; b = a++) {
        const ax = p[b].x, ay = p[b].y, bx = p[a].x, by = p[a].y, l = (bx - ax) ** 2 + (by - ay) ** 2;
        const u = l ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l)) : 0;
        best = Math.min(best, Math.hypot(x - ax - u * (bx - ax), y - ay - u * (by - ay)));
    }
    return best;
}
function mismatches(spans, W, H, r, region) {
    const polys = pathPolys(E.skylinePath(spans, W, H, r)), bad = [];
    for (let y = 0.5; y < 260; y += 1) for (let x = 0.5; x < W; x += 1)
        if (inPolys(polys, x, y) !== region(x, y) && distToPath(polys, x, y) > 1.5) bad.push([x, y]);
    return bad;
}
test("skylineBlur: the blur covers exactly the drawn merged shape (ears, fillets, rounded corners)", () => {
    const W = 800, H = 600, r = 20;
    // a drawer (y to 240) merged with two bar groups (strips to 36), one wider than the drawer
    const spans = [{ x0: 200, x1: 600, d: 240 }, { x0: 150, x1: 320, d: 36 }, { x0: 560, x1: 700, d: 36 }];
    const pieces = E.skylineBlur(spans, W, H, r);
    assert.deepEqual(mismatches(spans, W, H, r, (x, y) => inPieces(pieces, x, y)), []);
    // the old blur — the drawer's rect plus one rect for the strips — was off by whole corners
    const old = (x, y) => (x >= 200 && x <= 600 && y <= 240) || (x >= 150 && x <= 700 && y <= 36);
    const oldBad = mismatches(spans, W, H, r, old);
    assert.ok(oldBad.length > 100, String(oldBad.length));
    // a drawer at the right screen edge: no ear past the edge, a flare down the edge
    const right = [{ x0: 500, x1: 800, d: 240 }, { x0: 450, x1: 560, d: 36 }];
    assert.deepEqual(mismatches(right, W, H, r, (x, y) => inPieces(E.skylineBlur(right, W, H, r), x, y)), []);
    assert.deepEqual(E.skylineBlur([], W, H, r), []);
});
