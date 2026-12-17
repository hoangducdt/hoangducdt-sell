// Style presets: shape, spacing, typography, motion. Colours live in palette.js.
// Every preset has the same key shape as the base preset (tested).

function _merge(base, over) {
    const out = {};
    for (const k in base) {
        const b = base[k], o = over ? over[k] : undefined;
        if (b !== null && typeof b === "object" && !Array.isArray(b)) out[k] = _merge(b, o);
        else out[k] = o === undefined ? (Array.isArray(b) ? b.slice() : b) : (Array.isArray(o) ? o.slice() : o);
    }
    return out;
}

const EXPRESSIVE = {
    standard: [0.2, 0, 0, 1, 1, 1],
    standardAccel: [0.3, 0, 1, 1, 1, 1],
    standardDecel: [0, 0, 0, 1, 1, 1],
    emphasized: [0.05, 0, 2 / 15, 0.06, 1 / 6, 0.4, 5 / 24, 0.82, 0.25, 1, 1, 1],
    expressiveFastSpatial: [0.42, 1.67, 0.21, 0.9, 1, 1],
    expressiveDefaultSpatial: [0.38, 1.21, 0.22, 1, 1, 1],
    expressiveSlowSpatial: [0.39, 1.29, 0.35, 0.98, 1, 1],
    expressiveFastEffects: [0.31, 0.94, 0.34, 1, 1, 1],
    expressiveDefaultEffects: [0.34, 0.8, 0.34, 1, 1, 1],
    expressiveSlowEffects: [0.34, 0.88, 0.34, 1, 1, 1]
};

const BASE = {
    rounding: { small: 8, normal: 12, large: 16, extraLarge: 28, full: 1000 },
    spacing: { small: 6, normal: 10, large: 16, extraLarge: 24 },
    padding: { small: 5, normal: 10, large: 15, extraLarge: 20 },
    font: { size: { small: 11, normal: 13, larger: 15, large: 18, extraLarge: 28 } },
    bar: { floating: true, height: 36, margin: 8, pillPadding: 8, separatePills: true, iconSize: 16, attached: false },
    // Screen frame: bar + border around the screen, panels grow out of it (only the "framed" style).
    frame: { enabled: true, thickness: 0, radius: 20 },  // thickness > 0 adds a thin border on the other edges
    border: { width: 0, opacity: 0.0 },
    transparency: { enabled: false, base: 0.85, layers: 0.4 },
    shadow: { enabled: true, blur: 16, opacity: 0.35 },
    anim: {
        durations: {
            small: 200, normal: 400, large: 600, extraLarge: 1000,
            expressiveFastSpatial: 350, expressiveDefaultSpatial: 500, expressiveSlowSpatial: 650,
            expressiveFastEffects: 150, expressiveDefaultEffects: 200, expressiveSlowEffects: 300
        },
        curves: EXPRESSIVE
    }
};

const CALM = {};
for (const k in EXPRESSIVE) CALM[k] = k.indexOf("expressive") === 0 ? EXPRESSIVE.standard : EXPRESSIVE[k];

const PRESETS = {
    // Floating, separate translucent pills over the wallpaper; no screen band/frame.
    floating: _merge(BASE, {
        bar: { floating: true, height: 28, margin: 5, pillPadding: 6, separatePills: true, iconSize: 14 },
        frame: { enabled: false },
        transparency: { enabled: true, base: 0.68, layers: 0.12 }
    }),
    framed: BASE,
    flat: _merge(BASE, {
        rounding: { small: 4, normal: 6, large: 8, extraLarge: 12 },
        bar: { floating: false, margin: 0, separatePills: false },
        frame: { enabled: false, thickness: 0, radius: 10 },
        shadow: { enabled: false },
        anim: { curves: CALM }
    }),
    glass: _merge(BASE, {
        frame: { enabled: false },
        border: { width: 1, opacity: 0.15 },
        transparency: { enabled: true, base: 0.55, layers: 0.3 }
    }),
    compact: _merge(BASE, {
        rounding: { small: 6, normal: 8, large: 12, extraLarge: 20 },
        spacing: { small: 4, normal: 7, large: 12, extraLarge: 18 },
        padding: { small: 3, normal: 7, large: 11, extraLarge: 15 },
        font: { size: { small: 10, normal: 12, larger: 13, large: 15, extraLarge: 22 } },
        bar: { height: 30, margin: 6, pillPadding: 6, iconSize: 14 },
        frame: { enabled: false, thickness: 0, radius: 14 }
    }),
    // Separate groups attached to the bar's edge: outer corners square, inner corners rounded,
    // concave fillets join them to the screen edge.
    edge: _merge(BASE, {
        bar: { floating: false, height: 32, margin: 0, pillPadding: 10, separatePills: true, iconSize: 15, attached: true },
        frame: { enabled: false },
        shadow: { enabled: false }
    })
};

function names() {
    return Object.keys(PRESETS);
}

const LABELS = { floating: "Nổi", framed: "Khung", flat: "Phẳng", glass: "Kính", compact: "Gọn", edge: "Dính mép" };

function canonical(name) {
    const n = name;
    return PRESETS[n] ? n : "floating";
}

function label(name) {
    return LABELS[canonical(name)];
}

function resolve(name) {
    return _merge(PRESETS[canonical(name)], null);
}

// UI scale (0.75–2): sizes grow, everything else (opacities, flags, motion) stays.
const SCALED = { rounding: ["small", "normal", "large", "extraLarge"], spacing: null, padding: null,
                 bar: ["height", "margin", "pillPadding", "iconSize"], frame: ["thickness", "radius"], shadow: ["blur"] };
function scaled(style, factor) {
    const k = Math.max(0.75, Math.min(2, Number(factor) || 1));
    const out = JSON.parse(JSON.stringify(style));
    if (k === 1) return out;
    for (const group in SCALED) {
        if (!out[group]) continue;
        for (const key of SCALED[group] || Object.keys(out[group]))
            if (typeof out[group][key] === "number") out[group][key] = Math.round(out[group][key] * k);
    }
    for (const key in out.font.size) out.font.size[key] = Math.round(out.font.size[key] * k);
    return out;
}

// User bar size (bar.thickness / bar.iconSize in config) over the style's own; null keeps it.
function withBar(style, over) {
    const out = JSON.parse(JSON.stringify(style));
    const num = v => typeof v === "number" && isFinite(v);
    if (over && num(over.height)) out.bar.height = Math.round(Math.max(20, Math.min(72, over.height)));
    if (over && num(over.iconSize)) out.bar.iconSize = Math.round(Math.max(10, Math.min(32, over.iconSize)));
    return out;
}

// 6.85: interface density (appearance.density) — the gaps only: spacing and padding × 0.7 (compact) or
// × 1.35 (spacious); sizes, fonts and roundings stay
const DENSITIES = ["compact", "normal", "spacious"];
const DENSITY_K = { compact: 0.7, spacious: 1.35 };
function withDensity(style, density) {
    const out = JSON.parse(JSON.stringify(style));
    const k = DENSITY_K[density];
    if (!k) return out;
    for (const g of ["spacing", "padding"])
        for (const key in out[g] || {})
            if (typeof out[g][key] === "number") out[g][key] = Math.max(1, Math.round(out[g][key] * k));
    return out;
}

// Animation speed factor: the user's choice; performance mode caps it at 0.5 (faster), never slower;
// reduce motion (5.59): 0 — every animation instant
function animScale(chosen, performance, reduceMotion) {
    if (reduceMotion) return 0;
    const v = typeof chosen === "number" && chosen >= 0 ? chosen : 1.0;
    return performance ? Math.min(v, 0.5) : v;
}

if (typeof module !== "undefined") module.exports = { animScale, canonical, label, names, resolve, scaled, withBar, DENSITIES, withDensity };
