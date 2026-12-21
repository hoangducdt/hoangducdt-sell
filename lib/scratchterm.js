const EDGES = ["top", "bottom"];

function settings(c) {
    const o = c && typeof c === "object" ? c : {};
    const n = Number(o.lines), op = Number(o.opacity);
    return {
        edge: EDGES.indexOf(o.edge) >= 0 ? o.edge : "top",
        lines: isFinite(n) && o.lines !== "" && o.lines !== null ? Math.max(5, Math.min(60, Math.round(n))) : 25,
        opacity: isFinite(op) && o.opacity !== "" && o.opacity !== null ? Math.max(50, Math.min(100, Math.round(op))) : 90,
        hideOnFocusLoss: o.hideOnFocusLoss === true
    };
}

function argv(c) {
    const s = settings(c);
    return ["kitten", "quick-access-terminal", "--detach", "-o", "edge=" + s.edge, "-o", "lines=" + s.lines,
            "-o", "background_opacity=" + s.opacity / 100, "-o", "hide_on_focus_loss=" + (s.hideOnFocusLoss ? "yes" : "no")];
}

function missing(code, stderr) {
    return code === 127 || (code !== 0 && /unknown kitten|no kitten named/i.test(String(stderr || "")));
}

if (typeof module !== "undefined")
    module.exports = { EDGES, settings, argv, missing };
