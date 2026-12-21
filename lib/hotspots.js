const CORNERS = ["topLeft", "topRight", "bottomLeft", "bottomRight"];
const EDGES = ["top", "bottom", "left", "right"];
const KEYS = CORNERS.concat(EDGES);

function anchorsOf(key) {
    if (EDGES.indexOf(key) >= 0)
        return { top: key === "top", bottom: key === "bottom", left: key === "left", right: key === "right" };
    return { top: key.indexOf("top") === 0, bottom: key.indexOf("bottom") === 0,
             left: /Left$/.test(key), right: /Right$/.test(key) };
}

function active(hot, ctx) {
    hot = hot || {};
    ctx = ctx || {};
    const blocked = [];
    if (ctx.barEdge) blocked.push(ctx.barEdge);
    if (ctx.dockOn && ctx.dockEdge) blocked.push(ctx.dockEdge);
    return KEYS.filter(k => (hot[k] || "") !== "")
        .filter(k => EDGES.indexOf(k) < 0 || blocked.indexOf(k) < 0)
        .map(k => ({ key: k, action: hot[k], anchors: anchorsOf(k), edge: EDGES.indexOf(k) >= 0,
                     horizontal: k === "top" || k === "bottom" }));
}

if (typeof module !== "undefined") module.exports = { CORNERS, EDGES, KEYS, active, anchorsOf };
