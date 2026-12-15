// 6.25: drop-down ("quake") terminal: kitty's quick-access-terminal kitten (kitty ≥ 0.42) — a
// layer-shell panel, so it floats over every workspace on niri; running the kitten again toggles it.
// --detach: it outlives a shell restart. Options take effect when it starts (close it with Ctrl+D to
// apply new ones).
const EDGES = ["top", "bottom"];

function settings(c) {
    const o = c && typeof c === "object" ? c : {};
    const n = Number(o.lines), op = Number(o.opacity);
    return {
        edge: EDGES.indexOf(o.edge) >= 0 ? o.edge : "top",
        lines: isFinite(n) && o.lines !== "" && o.lines !== null ? Math.max(5, Math.min(60, Math.round(n))) : 25,
        opacity: isFinite(op) && o.opacity !== "" && o.opacity !== null ? Math.max(50, Math.min(100, Math.round(op))) : 90,   // %
        hideOnFocusLoss: o.hideOnFocusLoss === true
    };
}

function argv(c) {
    const s = settings(c);
    return ["kitten", "quick-access-terminal", "--detach", "-o", "edge=" + s.edge, "-o", "lines=" + s.lines,
            "-o", "background_opacity=" + s.opacity / 100, "-o", "hide_on_focus_loss=" + (s.hideOnFocusLoss ? "yes" : "no")];
}

// the kitten could not run: kitty not installed (127) or older than 0.42 (no such kitten)
function missing(code, stderr) {
    return code === 127 || (code !== 0 && /unknown kitten|no kitten named/i.test(String(stderr || "")));
}

if (typeof module !== "undefined")
    module.exports = { EDGES, settings, argv, missing };
