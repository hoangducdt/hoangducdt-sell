// Hot spots: the four screen corners and the middle of each edge. A spot with an action set
// is active; an edge midpoint is not active on the edge the bar or the dock sits on (the pointer
// lands there all the time to use them). Corners always stay.

const CORNERS = ["topLeft", "topRight", "bottomLeft", "bottomRight"];
const EDGES = ["top", "bottom", "left", "right"];
const KEYS = CORNERS.concat(EDGES);

function anchorsOf(key) {
    if (EDGES.indexOf(key) >= 0)
        return { top: key === "top", bottom: key === "bottom", left: key === "left", right: key === "right" };
    return { top: key.indexOf("top") === 0, bottom: key.indexOf("bottom") === 0,
             left: /Left$/.test(key), right: /Right$/.test(key) };
}

// hot: { key: action }; ctx: { barEdge, dockEdge, dockOn }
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
