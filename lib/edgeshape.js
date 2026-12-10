// SVG paths for panels attached to screen edges ("drawer" look).
// A panel occupies (0,0)-(w,h). Attached edges get concave "ears" of radius r that
// blend into the frame; free corners are convex. Ears extend r outside the box.

function _f(n) {
    return Math.round(n * 100) / 100;
}

// edges: { top, right, bottom, left } booleans
function path(w, h, r, edges) {
    const e = edges || {};
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    const A = (x, y, sweep) => "A " + _f(r) + " " + _f(r) + " 0 0 " + sweep + " " + _f(x) + " " + _f(y);
    const L = (x, y) => "L " + _f(x) + " " + _f(y);
    const kind = (hEdge, vEdge) => (hEdge && vEdge) ? "square" : hEdge ? "h" : vEdge ? "v" : "convex";

    const tl = kind(e.top, e.left), tr = kind(e.top, e.right), br = kind(e.bottom, e.right), bl = kind(e.bottom, e.left);
    const start = { square: [0, 0], convex: [r, 0], h: [-r, 0], v: [r, 0] }[tl];

    const seg = [];
    // TR: arrive along top (→), leave down the right edge
    if (tr === "square") seg.push(L(w, 0));
    else if (tr === "convex") seg.push(L(w - r, 0), A(w, r, 1));
    else if (tr === "h") seg.push(L(w + r, 0), A(w, r, 0));
    else seg.push(L(w - r, 0), A(w, -r, 0));
    // BR: arrive down the right edge, leave along the bottom (←)
    if (br === "square") seg.push(L(w, h));
    else if (br === "convex") seg.push(L(w, h - r), A(w - r, h, 1));
    else if (br === "h") seg.push(L(w, h - r), A(w + r, h, 0));
    else seg.push(L(w, h + r), A(w - r, h, 0));
    // BL: arrive along the bottom, leave up the left edge
    if (bl === "square") seg.push(L(0, h));
    else if (bl === "convex") seg.push(L(r, h), A(0, h - r, 1));
    else if (bl === "h") seg.push(L(-r, h), A(0, h - r, 0));
    else seg.push(L(r, h), A(0, h + r, 0));
    // TL: arrive up the left edge, end at start
    if (tl === "square") seg.push(L(0, 0));
    else if (tl === "convex") seg.push(L(0, r), A(r, 0, 1));
    else if (tl === "h") seg.push(L(0, r), A(-r, 0, 0));
    else seg.push(L(0, -r), A(r, 0, 0));

    return "M " + _f(start[0]) + " " + _f(start[1]) + " " + seg.join(" ") + " Z";
}

// The same shape as path(), as pieces a compositor blur region can take: the panel rect with a
// radius per corner (0 where it touches an attached edge) plus each concave "ear" as an r×r
// square minus a circle of radius r centred at (cx, cy).
function blurPieces(w, h, r, edges) {
    const e = edges || {};
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    const kind = (hEdge, vEdge) => (hEdge && vEdge) ? "square" : hEdge ? "h" : vEdge ? "v" : "convex";
    const k = { tl: kind(e.top, e.left), tr: kind(e.top, e.right), br: kind(e.bottom, e.right), bl: kind(e.bottom, e.left) };
    const radii = {};
    for (const c in k) radii[c] = k[c] === "convex" ? r : 0;
    const ears = [];
    const ear = (x, y, cx, cy) => ears.push({ x, y, w: r, h: r, cx, cy });
    if (k.tr === "h") ear(w, 0, w + r, r);
    if (k.tr === "v") ear(w - r, -r, w - r, -r);
    if (k.br === "h") ear(w, h - r, w + r, h - r);
    if (k.br === "v") ear(w - r, h, w - r, h + r);
    if (k.bl === "h") ear(-r, h - r, -r, h - r);
    if (k.bl === "v") ear(0, h, r, h + r);
    if (k.tl === "h") ear(-r, 0, -r, r);
    if (k.tl === "v") ear(0, -r, r, -r);
    return { radii, ears };
}

// Screen frame: full rect minus a rounded inner hole (use OddEvenFill).
// ins = { top, right, bottom, left } band thickness per edge, r = inner corner radius.
function frame(W, H, ins, r) {
    const x = ins.left, y = ins.top, w = Math.max(0, W - ins.left - ins.right), h = Math.max(0, H - ins.top - ins.bottom);
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    // A corner is rounded only where a bar/border runs along one of its edges;
    // corners touching the bare screen edge on both sides stay square.
    const rTL = (ins.top > 0 || ins.left > 0) ? r : 0, rTR = (ins.top > 0 || ins.right > 0) ? r : 0;
    const rBR = (ins.bottom > 0 || ins.right > 0) ? r : 0, rBL = (ins.bottom > 0 || ins.left > 0) ? r : 0;
    const A = (rr, ax, ay) => rr > 0 ? "A " + _f(rr) + " " + _f(rr) + " 0 0 1 " + _f(ax) + " " + _f(ay) + " " : "";
    return "M 0 0 L " + _f(W) + " 0 L " + _f(W) + " " + _f(H) + " L 0 " + _f(H) + " Z "
        + "M " + _f(x + rTL) + " " + _f(y) + " L " + _f(x + w - rTR) + " " + _f(y) + " " + A(rTR, x + w, y + rTR)
        + "L " + _f(x + w) + " " + _f(y + h - rBR) + " " + A(rBR, x + w - rBR, y + h)
        + "L " + _f(x + rBL) + " " + _f(y + h) + " " + A(rBL, x, y + h - rBL)
        + "L " + _f(x) + " " + _f(y + rTL) + " " + A(rTL, x + rTL, y) + "Z";
}

// bar.screens: array of output names, or a single name; empty = every screen; "!" + name = all but those.
function screenAllowed(only, name) {
    const list = Array.isArray(only) ? only : (typeof only === "string" && only ? [only] : []);
    if (list.length === 0) return true;
    // "!" + screen: every screen but those (lib/screencfg.js showOn, audit 6 R3#M1)
    if (list.every(e => typeof e === "string" && e.charAt(0) === "!")) return list.indexOf("!" + name) < 0;
    return list.indexOf(name) >= 0;
}

// The screens a bar / dock goes on: the chosen ones that are connected, or every screen when none
// of them is (a laptop with its monitor unplugged must still get a bar)
function allowedScreens(only, names) {
    const all = names || [];
    const m = all.filter(n => screenAllowed(only, n));
    return m.length ? m : all;
}

// Screens that need reserved space: those showing the bar and those showing the dock (in `all`'s order)
function reserveScreens(barNames, dockNames, all) {
    return (all || []).filter(n => (barNames || []).indexOf(n) >= 0 || (dockNames || []).indexOf(n) >= 0);
}
// The space reserved on one edge of a screen: the bar/frame's insets where the bar is shown (none on
// an auto-hidden bar's own edge), plus the dock's on its edge where the dock is shown.
// o = { edge, onBar, onDock, barEdge, insets, barAutoHidden, dockEdge, dockReserve }
function edgeZone(o) {
    const bar = o.onBar && !(o.barAutoHidden && o.edge === o.barEdge) ? (o.insets[o.edge] || 0) : 0;
    return bar + (o.onDock && o.edge === o.dockEdge ? o.dockReserve : 0);
}

// Insets for one screen: the frame is drawn only on allowed screens. An unknown screen
// name keeps the frame insets.
function screenInsets(insets, only, name) {
    if (!name || screenAllowed(only, name)) return insets;
    return { top: 0, bottom: 0, left: 0, right: 0 };
}

// bar.position → the screen edge the bar sits on (left/right = vertical bar).
function barEdge(pos) {
    return ["top", "bottom", "left", "right"].indexOf(pos) >= 0 ? pos : "top";
}

// Where a panel opened from the bar sits on a screen whose bar is on `edge`: attached to that edge,
// at the bar's start/end corner or its centre ("start" | "end" | "center"). Horizontal bars slide
// from the corner side (or out of the bar when `fromBar`); vertical bars always slide out of the bar.
// A vertical bar's end is the bottom (where its status items are), its start the top.
function panelPlace(edge, side, fromBar) {
    const e = barEdge(edge);
    const horiz = e === "top" || e === "bottom";
    const cross = side === "end" ? (horiz ? "right" : "bottom") : side === "start" ? (horiz ? "left" : "top") : "";
    return { edges: cross ? [e, cross] : [e], from: horiz && cross && !fromBar ? cross : e };
}

// A panel placed by panelPlace whose content (contentH) comes within `gap` of the space it has
// (availH) is stretched to the full height and attached to the far edge too (square corners there,
// like Settings), instead of stopping just short of the screen edge.
function fillPlace(place, contentH, availH, gap) {
    const full = contentH > availH - gap;
    const edges = place.edges.slice();
    if (full) {
        if (edges.indexOf("top") >= 0) edges.push("bottom");
        else if (edges.indexOf("bottom") >= 0) edges.push("top");
        else edges.push("top", "bottom");
    }
    return { edges: edges, from: place.from, height: full ? availH : contentH, full: full };
}

// Insets with the bar band (thickness `band`) on its edge and the frame border `t` elsewhere.
function barInsets(edge, band, t) {
    const e = barEdge(edge);
    return { top: e === "top" ? band : t, bottom: e === "bottom" ? band : t, left: e === "left" ? band : t, right: e === "right" ? band : t };
}

// Insets of one screen: o = { edge, frameOn, frameThickness, barOn, bar: { height, floating, margin } }.
// The frame's band is the bar's height; without the frame a floating bar adds its margins.
function bandInsets(o) {
    const t = o.frameOn ? o.frameThickness : 0;
    const band = o.barOn ? (o.frameOn ? o.bar.height : o.bar.height + (o.bar.floating ? o.bar.margin * 2 : 0)) : t;
    return barInsets(o.edge, band, t);
}

// ── Liquid union of top-attached shapes (drawer + the bar pill groups it touches) ──

// spans [{x0,x1,d}] hanging from the top edge (depth d) → connected components of the
// max-depth profile, each a list of [{x0,x1,d}] with distinct consecutive depths.
function skylineProfile(spans) {
    const ok = (spans || []).filter(s => s.x1 > s.x0 && s.d > 0);
    if (!ok.length) return [];
    const xs = [];
    ok.forEach(s => { xs.push(s.x0, s.x1); });
    xs.sort((a, b) => a - b);
    const bp = xs.filter((x, i) => i === 0 || x !== xs[i - 1]);
    const comps = [];
    let cur = null;
    for (let i = 0; i < bp.length - 1; i++) {
        const a = bp[i], b = bp[i + 1];
        let d = 0;
        ok.forEach(s => { if (s.x0 <= a && s.x1 >= b && s.d > d) d = s.d; });
        if (d <= 0) { cur = null; continue; }
        if (!cur) { cur = []; comps.push(cur); }
        const last = cur[cur.length - 1];
        if (last && last.d === d && last.x1 === a) last.x1 = b;
        else cur.push({ x0: a, x1: b, d });
    }
    return comps;
}

// The corners of the union (each component's outline, in order): c the vertex, s/e where its rounding
// starts and ends (rr from c along the two sides), kind: "sharp" (a screen corner: both sides on the
// edge), "convex" (shaved), "concave" (filled — the depth steps and the ears that flare along an edge).
// skylinePath draws them, skylineBlur blurs the same shape.
function _skylineCorners(spans, W, H, r) {
    const onB = (u, v) => (u.y === 0 && v.y === 0) || (u.y === H && v.y === H) || (u.x === 0 && v.x === 0) || (u.x === W && v.x === W);
    const out = [];
    for (const comp of skylineProfile(spans)) {
        const D = s => Math.min(H, s.d);
        const L = Math.max(0, comp[0].x0), R = Math.min(W, comp[comp.length - 1].x1);
        const v = [{ x: L, y: 0 }, { x: L, y: D(comp[0]) }];
        for (let i = 0; i < comp.length - 1; i++) {
            v.push({ x: comp[i].x1, y: D(comp[i]) }, { x: comp[i].x1, y: D(comp[i + 1]) });
        }
        v.push({ x: R, y: D(comp[comp.length - 1]) }, { x: R, y: 0 });
        const n = v.length, corners = [];
        for (let i = 0; i < n; i++) {
            const p = v[(i - 1 + n) % n], c = v[i], q = v[(i + 1) % n];
            const inB = onB(p, c), outB = onB(c, q);
            if (inB && outB) { corners.push({ c, kind: "sharp" }); continue; }
            const li = Math.hypot(c.x - p.x, c.y - p.y), lo = Math.hypot(q.x - c.x, q.y - c.y);
            if (li === 0 || lo === 0) continue;
            const di = { x: (c.x - p.x) / li, y: (c.y - p.y) / li }, dO = { x: (q.x - c.x) / lo, y: (q.y - c.y) / lo };
            let rr = r;
            if (!inB) rr = Math.min(rr, li / 2);
            if (!outB) rr = Math.min(rr, lo / 2);
            const s = inB ? { x: c.x + di.x * rr, y: c.y + di.y * rr } : { x: c.x - di.x * rr, y: c.y - di.y * rr };
            const e = outB ? { x: c.x - dO.x * rr, y: c.y - dO.y * rr } : { x: c.x + dO.x * rr, y: c.y + dO.y * rr };
            // (the outline runs down the left side first: a right turn in screen coordinates is convex)
            const kind = inB || outB ? "concave" : di.x * dO.y - di.y * dO.x < 0 ? "convex" : "concave";
            corners.push({ c, s, e, rr, kind });
        }
        out.push({ comp, L, R, D, corners });
    }
    return out;
}

// Outline of the union with every corner rounded by r: convex corners are shaved, concave
// ones filled, and where the outline leaves a screen edge it flares outward along the edge
// (the "ears" that make it look attached). Screen corners stay sharp.
function skylinePath(spans, W, H, r) {
    let out = "";
    for (const part of _skylineCorners(spans, W, H, r)) {
        let first = true;
        for (const k of part.corners) {
            if (k.kind === "sharp") { out += (first ? "M " : "L ") + _f(k.c.x) + " " + _f(k.c.y) + " "; first = false; continue; }
            out += (first ? "M " : "L ") + _f(k.s.x) + " " + _f(k.s.y) + " Q " + _f(k.c.x) + " " + _f(k.c.y) + " " + _f(k.e.x) + " " + _f(k.e.y) + " ";
            first = false;
        }
        out += "Z ";
    }
    return out.trim();
}

// The same shape as blur-region pieces (Quickshell Regions only combine rects and ellipses), applied
// in order, one level (nested child regions were not rebuilt when they moved — the circles never
// cut): { shape: rect | ellipse, op: add | sub, x, y, w, h }. The columns; each convex corner's
// square taken out, then its circle put back (the circle of radius rr tangent to both sides lies
// inside the shape); each concave corner and ear added as its square, then its circle taken out
// (that one lies outside the shape) — last, so nothing added after it fills it again. The arc is a
// circle where the drawn curve is quadratic: within a pixel. A plain rectangle for the bar strip
// blurred past the rounded corners and left the ears sharp: the panel and the strip read as two parts.
function skylineBlur(spans, W, H, r) {
    const rects = [], cutSq = [], putDisc = [], addSq = [], cutDisc = [];
    for (const part of _skylineCorners(spans, W, H, r)) {
        for (const s of part.comp) {
            const x0 = Math.max(0, s.x0), x1 = Math.min(W, s.x1);
            if (x1 > x0) rects.push({ shape: "rect", op: "add", x: x0, y: 0, w: x1 - x0, h: part.D(s) });
        }
        for (const k of part.corners) {
            if (k.kind === "sharp" || !(k.rr > 0)) continue;
            const o = { x: k.s.x + k.e.x - k.c.x, y: k.s.y + k.e.y - k.c.y };      // the circle's centre
            const sq = { shape: "rect", x: Math.min(k.c.x, o.x), y: Math.min(k.c.y, o.y), w: k.rr, h: k.rr };
            const disc = { shape: "ellipse", x: o.x - k.rr, y: o.y - k.rr, w: k.rr * 2, h: k.rr * 2 };
            if (k.kind === "convex") { cutSq.push(Object.assign({ op: "sub" }, sq)); putDisc.push(Object.assign({ op: "add" }, disc)); }
            else { addSq.push(Object.assign({ op: "add" }, sq)); cutDisc.push(Object.assign({ op: "sub" }, disc)); }
        }
    }
    return rects.concat(cutSq, putDisc, addSq, cutDisc);
}

// The edges of a screen that reserve space (edgeZone > 0): only those get a reservation window —
// one per edge on every screen was 8 windows, each a Quick window with its GL context (R5#2).
function reservedEdges(o) { return ["top", "bottom", "left", "right"].filter(e => edgeZone(Object.assign({}, o, { edge: e })) > 0); }

if (typeof module !== "undefined") module.exports = { reservedEdges, bandInsets, reserveScreens, edgeZone, allowedScreens, skylineProfile, skylinePath, skylineBlur, path, blurPieces, frame, screenAllowed, screenInsets, barEdge, barInsets, panelPlace, fillPlace };
