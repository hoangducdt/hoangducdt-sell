const STYLES = ["carousel", "grid", "compact"];
function style(x) { return STYLES.indexOf(x) >= 0 ? x : "carousel"; }

function cols(n, width, cell) {
    const fit = Math.max(1, Math.floor(width / Math.max(1, cell)));
    return Math.max(1, Math.min(6, fit, n));
}

function move(i, dir, n, c, st) {
    if (!(n > 0)) return 0;
    const wrap = k => ((k % n) + n) % n;
    if (dir === "next") return wrap(i + 1);
    if (dir === "prev") return wrap(i - 1);
    if (st !== "grid") return wrap(i + (dir === "down" ? 1 : -1));
    if (dir === "down") {
        if (i + c < n) return i + c;
        const lastRow = Math.floor((n - 1) / c);
        return Math.floor(i / c) < lastRow ? n - 1 : i % c;
    }
    if (i - c >= 0) return i - c;
    const col = i % c, lastRow = Math.floor((n - 1) / c);
    return Math.min(n - 1, lastRow * c + col);
}

if (typeof module !== "undefined") module.exports = { STYLES, style, cols, move };
