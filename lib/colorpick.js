// Colour picker + user theme helpers (theme editor in Settings → Giao diện).

function normHex(v) {
    let s = String(v || "").trim().toLowerCase().replace(/^#/, "");
    if (/^[0-9a-f]{3}$/.test(s)) s = s.split("").map(c => c + c).join("");
    return /^[0-9a-f]{6}$/.test(s) ? "#" + s : null;
}

function hsvToHex(h, s, v) {
    h = ((Number(h) % 360) + 360) % 360;
    s = Math.max(0, Math.min(1, Number(s)));
    v = Math.max(0, Math.min(1, Number(v)));
    const c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c;
    let r = 0, g = 0, b = 0;
    if (h < 60) [r, g, b] = [c, x, 0];
    else if (h < 120) [r, g, b] = [x, c, 0];
    else if (h < 180) [r, g, b] = [0, c, x];
    else if (h < 240) [r, g, b] = [0, x, c];
    else if (h < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    const to = n => Math.round((n + m) * 255).toString(16).padStart(2, "0");
    return "#" + to(r) + to(g) + to(b);
}

function hexToHsv(hex) {
    const n = normHex(hex);
    if (!n) return null;
    const i = parseInt(n.slice(1), 16);
    const r = (i >> 16 & 255) / 255, g = (i >> 8 & 255) / 255, b = (i & 255) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let h = 0;
    if (d > 0) {
        if (max === r) h = 60 * (((g - b) / d) % 6);
        else if (max === g) h = 60 * ((b - r) / d + 2);
        else h = 60 * ((r - g) / d + 4);
    }
    if (h < 0) h += 360;
    return { h, s: max === 0 ? 0 : d / max, v: max };
}

// (the fold of lib/fuzzy.js: a lib file loads no other one both in QML and in node)
function _fold(s) {
    return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
}

function filterThemes(items, query) {
    const q = _fold(query).trim();
    if (!q) return items.slice();
    return items.filter(i => _fold(i.label).indexOf(q) >= 0 || _fold(i.key).indexOf(q) >= 0);
}

function userThemeKey(name, existing) {
    const base = "user-" + (_fold(name).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "theme");
    let k = base, n = 2;
    while (existing && existing[k]) k = base + "-" + n++;
    return k;
}

if (typeof module !== "undefined") module.exports = { normHex, hsvToHex, hexToHsv, filterThemes, userThemeKey };
