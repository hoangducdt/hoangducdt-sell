// Material 3 colour roles (m3camelCase), sourced from matugen output, a preset, or a few base colours.

const ROLES = [
    "m3primary", "m3onPrimary", "m3primaryContainer", "m3onPrimaryContainer",
    "m3secondary", "m3onSecondary", "m3secondaryContainer", "m3onSecondaryContainer",
    "m3tertiary", "m3onTertiary", "m3tertiaryContainer", "m3onTertiaryContainer",
    "m3error", "m3onError", "m3errorContainer", "m3onErrorContainer",
    "m3background", "m3onBackground",
    "m3surface", "m3onSurface", "m3surfaceVariant", "m3onSurfaceVariant",
    "m3surfaceDim", "m3surfaceBright",
    "m3surfaceContainerLowest", "m3surfaceContainerLow", "m3surfaceContainer",
    "m3surfaceContainerHigh", "m3surfaceContainerHighest",
    "m3outline", "m3outlineVariant", "m3shadow", "m3scrim",
    "m3inverseSurface", "m3inverseOnSurface", "m3inversePrimary"
];

const HEX = /^#[0-9a-f]{6}$/;

function _rgb(hex) {
    const h = hex.replace("#", "");
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function _hex(rgb) {
    return "#" + rgb.map(c => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, "0")).join("");
}

// t = 0 → a, t = 1 → b
function mix(a, b, t) {
    const x = _rgb(a), y = _rgb(b);
    return _hex([0, 1, 2].map(i => x[i] + (y[i] - x[i]) * t));
}

function luminance(hex) {
    const c = _rgb(hex).map(v => {
        v /= 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

// WCAG contrast ratio of two colours (1 … 21)
function contrast(a, b) {
    const x = luminance(a), y = luminance(b);
    return Math.round((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) * 1000) / 1000;
}
// fg moved toward black or white (away from the backgrounds) until it reaches `ratio` on every one of `bgs`
function _reach(fg, bgs, ratio) {
    const worst = c => Math.min.apply(null, bgs.map(b => contrast(c, b)));
    if (worst(fg) >= ratio) return fg;
    const avg = bgs.reduce((s, b) => s + luminance(b), 0) / bgs.length;
    const target = avg > 0.18 ? "#000000" : "#ffffff";
    for (let t = 0.05; t < 1; t += 0.05) {
        const c = mix(fg, target, t);
        if (worst(c) >= ratio) return c;
    }
    return target;
}
const _SURFACES = ["m3surface", "m3surfaceContainerLow", "m3surfaceContainer", "m3surfaceContainerHigh", "m3surfaceContainerHighest"];
// A palette whose text roles read on its surfaces (WCAG AA: 4.5 for text, 3 for accents and
// outlines); colours that already do are kept, surfaces are never changed
// level "aaa" (high contrast, 5.59): text 7:1, primary / outline / on-colours 4.5:1 → else AA
function readable(raw, level) {
    const p = Object.assign({}, raw);
    const bgs = _SURFACES.map(k => p[k]).filter(validHex);
    if (!bgs.length) return p;
    const text = level === "aaa" ? 7 : 4.5, mark = level === "aaa" ? 4.5 : 3;
    for (const k of ["m3onSurface", "m3onSurfaceVariant", "m3onBackground"]) if (validHex(p[k])) p[k] = _reach(p[k], bgs, text);
    for (const k of ["m3primary", "m3outline"]) if (validHex(p[k])) p[k] = _reach(p[k], bgs, mark);
    for (const r of ["Primary", "Secondary", "Tertiary", "Error"]) {
        const c = "m3" + r.toLowerCase(), cc = c + "Container";
        if (validHex(p["m3on" + r]) && validHex(p[c])) p["m3on" + r] = _reach(p["m3on" + r], [p[c]], text);
        if (validHex(p["m3on" + r + "Container"]) && validHex(p[cc])) p["m3on" + r + "Container"] = _reach(p["m3on" + r + "Container"], [p[cc]], text);
    }
    return p;
}
// how opaque the glass of panels is: in light mode nearly opaque, so dark text never sits on a dark
// wallpaper showing through a pale veil
function glassAlpha(base, light) {
    return light ? Math.max(base, 0.9) : base;
}

function _on(c) {
    return luminance(c) > 0.3 ? mix(c, "#000000", 0.78) : mix(c, "#ffffff", 0.92);
}

function validHex(v) {
    if (typeof v !== "string") return null;
    v = v.toLowerCase();
    return HEX.test(v) ? v : null;
}

const _BASE_FALLBACK = { bg: "#111418", fg: "#e1e2e8", accent: "#9ccbfb", accent2: "#b9c8da", accent3: "#d3bfe6", error: "#ffb4ab" };

// base: { bg, fg, accent, accent2, accent3, error } — invalid entries fall back to defaults.
function fromBase(raw) {
    const b = {};
    for (const k in _BASE_FALLBACK) b[k] = validHex(raw ? raw[k] : null) || _BASE_FALLBACK[k];
    const bg = b.bg, fg = b.fg;
    const p = {};
    const accents = { Primary: b.accent, Secondary: b.accent2, Tertiary: b.accent3, Error: b.error };
    for (const name in accents) {
        const c = accents[name];
        const container = mix(c, bg, 0.68);
        p["m3" + name.toLowerCase()] = c;
        p["m3on" + name] = _on(c);
        p["m3" + name.toLowerCase() + "Container"] = container;
        p["m3on" + name + "Container"] = mix(c, fg, 0.55);
    }
    p.m3background = bg;
    p.m3onBackground = fg;
    p.m3surface = bg;
    p.m3onSurface = fg;
    p.m3surfaceVariant = mix(bg, fg, 0.16);
    p.m3onSurfaceVariant = mix(fg, bg, 0.25);
    p.m3surfaceDim = mix(bg, "#000000", 0.15);
    p.m3surfaceBright = mix(bg, fg, 0.2);
    p.m3surfaceContainerLowest = mix(bg, "#000000", 0.3);
    p.m3surfaceContainerLow = mix(bg, fg, 0.04);
    p.m3surfaceContainer = mix(bg, fg, 0.07);
    p.m3surfaceContainerHigh = mix(bg, fg, 0.11);
    p.m3surfaceContainerHighest = mix(bg, fg, 0.15);
    p.m3outline = mix(fg, bg, 0.55);
    p.m3outlineVariant = mix(fg, bg, 0.78);
    p.m3shadow = "#000000";
    p.m3scrim = "#000000";
    p.m3inverseSurface = fg;
    p.m3inverseOnSurface = bg;
    p.m3inversePrimary = mix(b.accent, luminance(bg) < 0.3 ? "#000000" : "#ffffff", 0.45);
    return p;
}

const DEFAULT_DARK = fromBase({ bg: "#111418", fg: "#e1e2e8", accent: "#9ccbfb", accent2: "#b9c8da", accent3: "#d3bfe6", error: "#ffb4ab" });
const DEFAULT_LIGHT = fromBase({ bg: "#f8f9ff", fg: "#191c20", accent: "#32628d", accent2: "#526070", accent3: "#6b5778", error: "#ba1a1a" });

// Theme presets. `light` is optional: dark-only themes stay dark in light mode.
const PRESETS = {
    frappe: {
        label: "Frappé",
        dark: { bg: "#303446", fg: "#c6d0f5", accent: "#8caaee", accent2: "#f4b8e4", accent3: "#a6d189", error: "#e78284" }
    },
    dracula: {
        label: "Dracula",
        dark: { bg: "#282a36", fg: "#f8f8f2", accent: "#bd93f9", accent2: "#ff79c6", accent3: "#50fa7b", error: "#ff5555" }
    },
    onedark: {
        label: "One Dark",
        dark: { bg: "#282c34", fg: "#abb2bf", accent: "#61afef", accent2: "#c678dd", accent3: "#98c379", error: "#e06c75" }
    },
    monokai: {
        label: "Monokai",
        dark: { bg: "#272822", fg: "#f8f8f2", accent: "#a6e22e", accent2: "#fd971f", accent3: "#66d9ef", error: "#f92672" }
    },
    solarized: {
        label: "Solarized",
        dark: { bg: "#002b36", fg: "#93a1a1", accent: "#268bd2", accent2: "#d33682", accent3: "#859900", error: "#dc322f" },
        light: { bg: "#fdf6e3", fg: "#586e75", accent: "#268bd2", accent2: "#d33682", accent3: "#859900", error: "#dc322f" }
    },
    github: {
        label: "GitHub",
        dark: { bg: "#0d1117", fg: "#c9d1d9", accent: "#58a6ff", accent2: "#bc8cff", accent3: "#3fb950", error: "#f85149" },
        light: { bg: "#ffffff", fg: "#24292f", accent: "#0969da", accent2: "#8250df", accent3: "#1a7f37", error: "#cf222e" }
    },
    ayu: {
        label: "Ayu Dark",
        dark: { bg: "#0b0e14", fg: "#bfbdb6", accent: "#e6b450", accent2: "#59c2ff", accent3: "#aad94c", error: "#f07178" },
        light: { bg: "#fcfcfc", fg: "#5c6166", accent: "#ffaa33", accent2: "#399ee6", accent3: "#86b300", error: "#f07171" }
    },
    kanagawa: {
        label: "Kanagawa",
        dark: { bg: "#1f1f28", fg: "#dcd7ba", accent: "#7e9cd8", accent2: "#957fb8", accent3: "#98bb6c", error: "#e82424" },
        light: { bg: "#f2ecbc", fg: "#545464", accent: "#4d699b", accent2: "#624c83", accent3: "#6f894e", error: "#c84053" }
    },
    nightowl: {
        label: "Night Owl",
        dark: { bg: "#011627", fg: "#d6deeb", accent: "#82aaff", accent2: "#c792ea", accent3: "#addb67", error: "#ef5350" }
    },
    cyberpunk: {
        label: "Cyberpunk",
        dark: { bg: "#000b1e", fg: "#0abdc6", accent: "#0abdc6", accent2: "#ea00d9", accent3: "#00ff9c", error: "#ff003c" }
    },
    obsidian: {
        label: "Obsidian",
        dark: { bg: "#0b0b0d", fg: "#e6e6e6", accent: "#d8d8d8", accent2: "#a0a0a0", accent3: "#8f8f8f", error: "#ff5555" }
    },
    vesper: {
        label: "Vesper",
        dark: { bg: "#101010", fg: "#ffffff", accent: "#ffc799", accent2: "#99ffe4", accent3: "#a0a0a0", error: "#ff8080" }
    },
    carbon: {
        label: "Carbon",
        dark: { bg: "#161616", fg: "#f4f4f4", accent: "#78a9ff", accent2: "#be95ff", accent3: "#42be65", error: "#fa4d56" },
        light: { bg: "#ffffff", fg: "#161616", accent: "#0f62fe", accent2: "#8a3ffc", accent3: "#198038", error: "#da1e28" }
    },
    horizon: {
        label: "Horizon",
        dark: { bg: "#1c1e26", fg: "#e0e0e0", accent: "#e95678", accent2: "#fab795", accent3: "#29d398", error: "#f43e5c" }
    },
    poimandres: {
        label: "Poimandres",
        dark: { bg: "#1b1e28", fg: "#a6accd", accent: "#add7ff", accent2: "#fcc5e9", accent3: "#5de4c7", error: "#d0679d" }
    },
    palenight: {
        label: "Palenight",
        dark: { bg: "#292d3e", fg: "#a6accd", accent: "#82aaff", accent2: "#c792ea", accent3: "#c3e88d", error: "#f07178" }
    },
    panda: {
        label: "Panda",
        dark: { bg: "#292a2b", fg: "#e6e6e6", accent: "#19f9d8", accent2: "#ff75b5", accent3: "#6fc1ff", error: "#ff4b82" }
    },
    espresso: {
        label: "Espresso",
        dark: { bg: "#2a211c", fg: "#e0d6c8", accent: "#c49a6c", accent2: "#e3b07a", accent3: "#8fa86b", error: "#d75f5f" }
    },
    mariana: {
        label: "Mariana",
        dark: { bg: "#303841", fg: "#d8dee9", accent: "#6699cc", accent2: "#c594c5", accent3: "#99c794", error: "#ec5f66" }
    },
    flexoki: {
        label: "Flexoki",
        dark: { bg: "#100f0f", fg: "#cecdc3", accent: "#4385be", accent2: "#ce5d97", accent3: "#879a39", error: "#d14d41" },
        light: { bg: "#fffcf0", fg: "#100f0f", accent: "#205ea6", accent2: "#a02f6f", accent3: "#66800b", error: "#af3029" }
    },
    material: {
        label: "Material Ocean",
        dark: { bg: "#0f111a", fg: "#8f93a2", accent: "#84ffff", accent2: "#c792ea", accent3: "#c3e88d", error: "#ff5370" }
    },
    android: {
        label: "Android",
        dark: { bg: "#1b1b1f", fg: "#e4e1e6", accent: "#3ddc84", accent2: "#a8c7fa", accent3: "#ffd666", error: "#ffb4ab" },
        light: { bg: "#fbfdf8", fg: "#1a1c19", accent: "#006d3b", accent2: "#3d5ba9", accent3: "#7a5900", error: "#ba1a1a" }
    },
    catppuccin: {
        label: "Mocha",
        dark: { bg: "#1e1e2e", fg: "#cdd6f4", accent: "#89b4fa", accent2: "#f5c2e7", accent3: "#a6e3a1", error: "#f38ba8" },
        light: { bg: "#eff1f5", fg: "#4c4f69", accent: "#1e66f5", accent2: "#ea76cb", accent3: "#40a02b", error: "#d20f39" }
    },
    gruvbox: {
        label: "Gruvbox",
        dark: { bg: "#282828", fg: "#ebdbb2", accent: "#fabd2f", accent2: "#83a598", accent3: "#b8bb26", error: "#fb4934" },
        light: { bg: "#fbf1c7", fg: "#3c3836", accent: "#b57614", accent2: "#076678", accent3: "#79740e", error: "#9d0006" }
    },
    nord: {
        label: "Nord",
        dark: { bg: "#2e3440", fg: "#eceff4", accent: "#88c0d0", accent2: "#81a1c1", accent3: "#a3be8c", error: "#bf616a" },
        light: { bg: "#eceff4", fg: "#2e3440", accent: "#5e81ac", accent2: "#81a1c1", accent3: "#a3be8c", error: "#bf616a" }
    },
    tokyonight: {
        label: "Tokyo Night",
        dark: { bg: "#1a1b26", fg: "#c0caf5", accent: "#7aa2f7", accent2: "#bb9af7", accent3: "#9ece6a", error: "#f7768e" },
        light: { bg: "#e1e2e7", fg: "#3760bf", accent: "#2e7de9", accent2: "#9854f1", accent3: "#587539", error: "#f52a65" }
    },
    rosepine: {
        label: "Rosé Pine",
        dark: { bg: "#191724", fg: "#e0def4", accent: "#c4a7e7", accent2: "#ebbcba", accent3: "#9ccfd8", error: "#eb6f92" },
        light: { bg: "#faf4ed", fg: "#575279", accent: "#907aa9", accent2: "#d7827e", accent3: "#56949f", error: "#b4637a" }
    },
    everforest: {
        label: "Everforest",
        dark: { bg: "#2d353b", fg: "#d3c6aa", accent: "#a7c080", accent2: "#7fbbb3", accent3: "#dbbc7f", error: "#e67e80" },
        light: { bg: "#fdf6e3", fg: "#5c6a72", accent: "#8da101", accent2: "#3a94c5", accent3: "#dfa000", error: "#f85552" }
    }
};

function presetNames() {
    return Object.keys(PRESETS);
}

function _lookup(name, users) {
    return (users && users[name]) || PRESETS[name];
}

function preset(name, mode, users) {
    const p = _lookup(name, users);
    if (!p) return mode === "light" ? Object.assign({}, DEFAULT_LIGHT) : Object.assign({}, DEFAULT_DARK);
    return fromBase((mode === "light" && p.light) ? p.light : p.dark);
}

function presetLabel(name, users) {
    const p = _lookup(name, users);
    return (p && p.label) || name;
}

// Colours for a preset card: [bg, fg, accent, accent2, accent3, error].
function presetSwatch(name, mode, users) {
    const p = _lookup(name, users);
    if (!p) return [];
    const b = (mode === "light" && p.light) ? p.light : p.dark;
    return [b.bg, b.fg, b.accent, b.accent2, b.accent3, b.error];
}

function _camel(snake) {
    return "m3" + snake.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
}

function _isObj(v) {
    return v !== null && typeof v === "object" && !Array.isArray(v);
}

function _value(v, mode) {
    for (let i = 0; i < 4 && _isObj(v); i++) {
        if (mode && v[mode] !== undefined) v = v[mode];
        else v = v.hex !== undefined ? v.hex : v.color !== undefined ? v.color : v.default;
    }
    return validHex(v);
}

// Accepted shapes:
//  flat           { primary: "#hex", ..., mode?: "dark" }       (mode mismatch → ignored)
//  per mode       { dark: {primary..}, light: {...} }  or under `colors` (our gen-colors.sh, matugen 2)
//  per role       { colors: { primary: { dark, light, default } } }  (matugen 4 JSON)
function fromScheme(json, fallback, mode) {
    const out = Object.assign({}, fallback || DEFAULT_DARK);
    if (!_isObj(json)) return out;
    if (mode && typeof json.mode === "string" && json.mode !== mode) return out;
    let src = _isObj(json.colors) ? json.colors : json;
    if ((_isObj(src.dark) && _value(src.dark) === null) || (_isObj(src.light) && _value(src.light) === null))
        src = _isObj(src[mode || "dark"]) ? src[mode || "dark"] : {};
    for (const k in src) {
        if (!Object.prototype.hasOwnProperty.call(src, k)) continue;
        const role = k.indexOf("m3") === 0 ? k : _camel(k);
        const v = _value(src[k], mode);
        if (v && ROLES.indexOf(role) >= 0) out[role] = v;
    }
    return out;
}

// matugen's --source-color-index (0 = the wallpaper's most dominant colour … 4); anything else is 0
function sourceIndex(v) {
    const n = typeof v === "string" && /^[0-4]$/.test(v) ? Number(v) : v;
    return Number.isInteger(n) && n >= 0 && n <= 4 ? n : 0;
}
if (typeof module !== "undefined")
    module.exports = { contrast, readable, glassAlpha, ROLES, DEFAULT_DARK, DEFAULT_LIGHT, validHex, mix, luminance, fromBase, fromScheme, preset, presetNames, PRESETS, presetLabel, presetSwatch, sourceIndex };
