// 6.132: Notch / Dynamic Island bar (docs/6.132-bar-island.md). bar.island: "off" (as the style) |
// "notch" (the centre group hangs from the screen edge: square corners there, concave fillets into it) |
// "island" (the centre group is always a floating pill). Only a horizontal bar of separate groups.

const MODES = ["off", "notch", "island"];
function normalize(m) { return MODES.indexOf(m) >= 0 ? m : "off"; }

// o: { vertical, framed, separate (groups drawn apart), styleAttached } → "attached" | "pill" | ""
function shapeOf(mode, o) {
    const m = normalize(mode);
    if (m === "off" || !o || o.vertical || o.framed || !o.separate) return "";
    return m === "notch" ? "attached" : "pill";
}
function active(mode, o) { return shapeOf(mode, o) !== ""; }

if (typeof module !== "undefined") module.exports = { MODES, normalize, shapeOf, active };
