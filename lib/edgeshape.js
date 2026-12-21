function _f(n) {
    return Math.round(n * 100) / 100;
}

function path(w, h, r, edges) {
    const e = edges || {};
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    const A = (x, y, sweep) => "A " + _f(r) + " " + _f(r) + " 0 0 " + sweep + " " + _f(x) + " " + _f(y);
    const L = (x, y) => "L " + _f(x) + " " + _f(y);
    const kind = (hEdge, vEdge) => (hEdge && vEdge) ? "square" : hEdge ? "h" : vEdge ? "v" : "convex";

    const tl = kind(e.top, e.left), tr = kind(e.top, e.right), br = kind(e.bottom, e.right), bl = kind(e.bottom, e.left);
    const start = { square: [0, 0], convex: [r, 0], h: [-r, 0], v: [r, 0] }[tl];

    const seg = [];
    if (tr === "square") seg.push(L(w, 0));
    else if (tr === "convex") seg.push(L(w - r, 0), A(w, r, 1));
    else if (tr === "h") seg.push(L(w + r, 0), A(w, r, 0));
    else seg.push(L(w - r, 0), A(w, -r, 0));
    if (br === "square") seg.push(L(w, h));
    else if (br === "convex") seg.push(L(w, h - r), A(w - r, h, 1));
    else if (br === "h") seg.push(L(w, h - r), A(w + r, h, 0));
    else seg.push(L(w, h + r), A(w - r, h, 0));
    if (bl === "square") seg.push(L(0, h));
    else if (bl === "convex") seg.push(L(r, h), A(0, h - r, 1));
    else if (bl === "h") seg.push(L(-r, h), A(0, h - r, 0));
    else seg.push(L(r, h), A(0, h + r, 0));
    if (tl === "square") seg.push(L(0, 0));
    else if (tl === "convex") seg.push(L(0, r), A(r, 0, 1));
    else if (tl === "h") seg.push(L(0, r), A(-r, 0, 0));
    else seg.push(L(0, -r), A(r, 0, 0));

    return "M " + _f(start[0]) + " " + _f(start[1]) + " " + seg.join(" ") + " Z";
}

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

function frame(W, H, ins, r) {
    const x = ins.left, y = ins.top, w = Math.max(0, W - ins.left - ins.right), h = Math.max(0, H - ins.top - ins.bottom);
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    const rTL = (ins.top > 0 || ins.left > 0) ? r : 0, rTR = (ins.top > 0 || ins.right > 0) ? r : 0;
    const rBR = (ins.bottom > 0 || ins.right > 0) ? r : 0, rBL = (ins.bottom > 0 || ins.left > 0) ? r : 0;
    const A = (rr, ax, ay) => rr > 0 ? "A " + _f(rr) + " " + _f(rr) + " 0 0 1 " + _f(ax) + " " + _f(ay) + " " : "";
    return "M 0 0 L " + _f(W) + " 0 L " + _f(W) + " " + _f(H) + " L 0 " + _f(H) + " Z "
        + "M " + _f(x + rTL) + " " + _f(y) + " L " + _f(x + w - rTR) + " " + _f(y) + " " + A(rTR, x + w, y + rTR)
        + "L " + _f(x + w) + " " + _f(y + h - rBR) + " " + A(rBR, x + w - rBR, y + h)
        + "L " + _f(x + rBL) + " " + _f(y + h) + " " + A(rBL, x, y + h - rBL)
        + "L " + _f(x) + " " + _f(y + rTL) + " " + A(rTL, x + rTL, y) + "Z";
}

function screenAllowed(only, name) {
    const list = Array.isArray(only) ? only : (typeof only === "string" && only ? [only] : []);
    if (list.length === 0) return true;
    if (list.every(e => typeof e === "string" && e.charAt(0) === "!")) return list.indexOf("!" + name) < 0;
    return list.indexOf(name) >= 0;
}

function allowedScreens(only, names) {
    const all = names || [];
    const m = all.filter(n => screenAllowed(only, n));
    return m.length ? m : all;
}

function reserveScreens(barNames, dockNames, all) {
    return (all || []).filter(n => (barNames || []).indexOf(n) >= 0 || (dockNames || []).indexOf(n) >= 0);
}
function edgeZone(o) {
    const bar = o.onBar && !(o.barAutoHidden && o.edge === o.barEdge) ? (o.insets[o.edge] || 0) : 0;
    return bar + (o.onDock && o.edge === o.dockEdge ? o.dockReserve : 0);
}

function screenInsets(insets, only, name) {
    if (!name || screenAllowed(only, name)) return insets;
    return { top: 0, bottom: 0, left: 0, right: 0 };
}

function barEdge(pos) {
    return ["top", "bottom", "left", "right"].indexOf(pos) >= 0 ? pos : "top";
}

function panelPlace(edge, side, fromBar) {
    const e = barEdge(edge);
    const horiz = e === "top" || e === "bottom";
    const cross = side === "end" ? (horiz ? "right" : "bottom") : side === "start" ? (horiz ? "left" : "top") : "";
    return { edges: cross ? [e, cross] : [e], from: horiz && cross && !fromBar ? cross : e };
}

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

function barInsets(edge, band, t) {
    const e = barEdge(edge);
    return { top: e === "top" ? band : t, bottom: e === "bottom" ? band : t, left: e === "left" ? band : t, right: e === "right" ? band : t };
}

function bandInsets(o) {
    const t = o.frameOn ? o.frameThickness : 0;
    const band = o.barOn ? (o.frameOn ? o.bar.height : o.bar.height + (o.bar.floating ? o.bar.margin * 2 : 0)) : t;
    return barInsets(o.edge, band, t);
}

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
            const kind = inB || outB ? "concave" : di.x * dO.y - di.y * dO.x < 0 ? "convex" : "concave";
            corners.push({ c, s, e, rr, kind });
        }
        out.push({ comp, L, R, D, corners });
    }
    return out;
}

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

function skylineBlur(spans, W, H, r) {
    const rects = [], cutSq = [], putDisc = [], addSq = [], cutDisc = [];
    for (const part of _skylineCorners(spans, W, H, r)) {
        for (const s of part.comp) {
            const x0 = Math.max(0, s.x0), x1 = Math.min(W, s.x1);
            if (x1 > x0) rects.push({ shape: "rect", op: "add", x: x0, y: 0, w: x1 - x0, h: part.D(s) });
        }
        for (const k of part.corners) {
            if (k.kind === "sharp" || !(k.rr > 0)) continue;
            const o = { x: k.s.x + k.e.x - k.c.x, y: k.s.y + k.e.y - k.c.y };
            const sq = { shape: "rect", x: Math.min(k.c.x, o.x), y: Math.min(k.c.y, o.y), w: k.rr, h: k.rr };
            const disc = { shape: "ellipse", x: o.x - k.rr, y: o.y - k.rr, w: k.rr * 2, h: k.rr * 2 };
            if (k.kind === "convex") { cutSq.push(Object.assign({ op: "sub" }, sq)); putDisc.push(Object.assign({ op: "add" }, disc)); }
            else { addSq.push(Object.assign({ op: "add" }, sq)); cutDisc.push(Object.assign({ op: "sub" }, disc)); }
        }
    }
    return rects.concat(cutSq, putDisc, addSq, cutDisc);
}

function reservedEdges(o) { return ["top", "bottom", "left", "right"].filter(e => edgeZone(Object.assign({}, o, { edge: e })) > 0); }

if (typeof module !== "undefined") module.exports = { reservedEdges, bandInsets, reserveScreens, edgeZone, allowedScreens, skylineProfile, skylinePath, skylineBlur, path, blurPieces, frame, screenAllowed, screenInsets, barEdge, barInsets, panelPlace, fillPlace };
