// 6.135: the crosshair overlay (docs/6.135-crosshair.md). Codes in the "0;P;c;1;h;0;…" form shooters
// share: a version, then sections (P primary, A aim-down-sights, S sniper) of key;value pairs. Only the
// primary profile is read; keys this overlay does not draw (firing error, movement…) are skipped.

const COLORS = ["#ffffff", "#00ff00", "#7fff00", "#dfff00", "#ffff00", "#00ffff", "#ff00ff", "#ff0000"];
const CUSTOM = 8;

const DEFAULT = {
    color: COLORS[0],
    outline: true, outlineThickness: 1, outlineOpacity: 0.5,
    dot: false, dotThickness: 2, dotOpacity: 1,
    inner: { show: true, length: 6, vlength: 6, split: false, thickness: 2, offset: 3, opacity: 0.8 },
    outer: { show: true, length: 2, vlength: 2, split: false, thickness: 2, offset: 10, opacity: 0.35 },
    ring: { show: false, radius: 8, thickness: 2, opacity: 1 },
};

function _copy(s) { return JSON.parse(JSON.stringify(s)); }
function _clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

// key → [field path, kind, lo, hi] (kind: b = on / off, n = number)
const KEYS = {
    h: ["outline", "b"], t: ["outlineThickness", "n", 1, 6], o: ["outlineOpacity", "n", 0, 1],
    d: ["dot", "b"], z: ["dotThickness", "n", 1, 6], a: ["dotOpacity", "n", 0, 1],
    rb: ["ring.show", "b"], rr: ["ring.radius", "n", 2, 40], rt: ["ring.thickness", "n", 1, 10], ra: ["ring.opacity", "n", 0, 1],
};
for (const [p, set] of [["0", "inner"], ["1", "outer"]]) {
    KEYS[p + "b"] = [set + ".show", "b"];
    KEYS[p + "t"] = [set + ".thickness", "n", 0, 10];
    KEYS[p + "l"] = [set + ".length", "n", 0, 20];
    KEYS[p + "v"] = [set + ".vlength", "n", 0, 20];
    KEYS[p + "g"] = [set + ".split", "b"];
    KEYS[p + "o"] = [set + ".offset", "n", 0, 20];
    KEYS[p + "a"] = [set + ".opacity", "n", 0, 1];
}
function _get(s, path) { return path.split(".").reduce((o, k) => o[k], s); }
function _set(s, path, v) { const k = path.split("."); const last = k.pop(); k.reduce((o, x) => o[x], s)[last] = v; }

// A code → a style, or null when it is not one
function parse(code) {
    if (typeof code !== "string") return null;
    const t = code.trim().split(";");
    if (!/^\d+$/.test(t[0])) return null;
    const s = _copy(DEFAULT);
    let section = "", c = 0, u = "";
    for (let i = 1; i < t.length;) {
        if (/^[A-Z]$/.test(t[i])) { section = t[i]; i++; continue; }
        const key = t[i], val = t[i + 1];
        if (!key || val === undefined || val === "") return null;
        if (key !== "u" && !/^-?(\d+\.?\d*|\.\d+)$/.test(val)) return null;
        i += 2;
        if (section !== "P") continue;
        if (key === "c") { c = _clamp(Math.round(Number(val)), 0, CUSTOM); continue; }
        if (key === "u") { u = val; continue; }
        const k = KEYS[key];
        if (!k) continue;
        const n = Number(val);
        _set(s, k[0], k[1] === "b" ? n !== 0 : _clamp(n, k[2], k[3]));
    }
    s.color = c === CUSTOM ? (/^[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(u) ? "#" + u.slice(0, 6).toLowerCase() : DEFAULT.color) : COLORS[c];
    // not split: the vertical arms are as long as the horizontal ones
    for (const set of ["inner", "outer"]) if (!s[set].split) s[set].vlength = s[set].length;
    return s;
}

function _num(n) { return String(Math.round(n * 1000) / 1000); }

// A style → the shortest code that reads back as it (only what differs from the default)
function encode(style) {
    const s = style || DEFAULT, out = ["0", "P"];
    const ci = COLORS.indexOf(String(s.color).toLowerCase());
    if (ci > 0) out.push("c", String(ci));
    else if (ci < 0) out.push("c", String(CUSTOM), "u", String(s.color).replace("#", "").toUpperCase().slice(0, 6) + "FF");
    for (const key of Object.keys(KEYS)) {
        const [path, kind] = KEYS[key];
        if ((key === "0v" || key === "1v") && !_get(s, path.replace("vlength", "split"))) continue;
        const v = _get(s, path), d = _get(DEFAULT, path);
        if (v === d) continue;
        out.push(key, kind === "b" ? (v ? "1" : "0") : _num(v));
    }
    return out.join(";");
}

// What to draw around the centre (0, 0): outlines first, then the parts — { x, y, w, h, outline, opacity }
function rects(style) {
    const s = style || DEFAULT, parts = [];
    for (const set of [s.inner, s.outer]) {
        if (!set.show || set.thickness <= 0) continue;
        const th = set.thickness, off = set.offset, a = -Math.floor(th / 2), L = set.length, V = set.split ? set.vlength : set.length;
        if (L > 0) {
            parts.push({ x: off, y: a, w: L, h: th, opacity: set.opacity });
            parts.push({ x: -off - L, y: a, w: L, h: th, opacity: set.opacity });
        }
        if (V > 0) {
            parts.push({ x: a, y: off, w: th, h: V, opacity: set.opacity });
            parts.push({ x: a, y: -off - V, w: th, h: V, opacity: set.opacity });
        }
    }
    if (s.dot && s.dotThickness > 0) {
        const z = s.dotThickness, a = -Math.floor(z / 2);
        parts.push({ x: a, y: a, w: z, h: z, opacity: s.dotOpacity });
    }
    const t = s.outline ? s.outlineThickness : 0;
    const lines = t > 0 ? parts.map(p => ({ x: p.x - t, y: p.y - t, w: p.w + 2 * t, h: p.h + 2 * t, outline: true, opacity: s.outlineOpacity })) : [];
    return lines.concat(parts.map(p => Object.assign({ outline: false }, p)));
}

// Half the side of a square around the centre that holds every rectangle (and optional ring) (at least 1)
function extent(style) {
    let e = 1;
    for (const r of rects(style)) e = Math.max(e, Math.abs(r.x), Math.abs(r.y), Math.abs(r.x + r.w), Math.abs(r.y + r.h));
    const s = style || DEFAULT;
    if (s.ring && s.ring.show && s.ring.radius > 0 && s.ring.thickness > 0) {
        const t = s.outline ? s.outlineThickness : 0;
        e = Math.max(e, Math.ceil(s.ring.radius + s.ring.thickness / 2 + t));
    }
    return e;
}

// 6.135.2: shapes to start from (Settings shows each as a tile); picking one keeps the colour
const PRESETS = [
    { id: "cross", label: "Chữ thập", code: "0;P;h;0;0l;4;0o;2;0a;1;1b;0" },
    { id: "crossDot", label: "Chữ thập + chấm", code: "0;P;h;0;d;1;z;2;0t;2;0l;5;0o;4;0a;1;1b;0" },
    { id: "dot", label: "Chấm", code: "0;P;h;1;d;1;z;4;0b;0;1b;0" },
    { id: "tiny", label: "Nhỏ", code: "0;P;h;0;0t;1;0l;3;0o;2;0a;1;1b;0" },
    { id: "plus", label: "Dấu cộng", code: "0;P;h;1;0t;2;0l;7;0o;0;0a;1;1b;0" },
    { id: "classic", label: "Hai lớp vạch", code: "0;P" },
    { id: "circle", label: "Vòng tròn", code: "0;P;h;1;0b;0;1b;0;rb;1;rr;7;rt;2;ra;1" },
    { id: "circleDot", label: "Vòng + chấm", code: "0;P;h;1;d;1;z;2;0b;0;1b;0;rb;1;rr;8;rt;2;ra;1" },
    { id: "circleCross", label: "Vòng + chữ thập", code: "0;P;h;1;0t;2;0l;4;0o;8;0a;1;1b;0;rb;1;rr;8;rt;2;ra;0.9" },
    { id: "circleCrossDot", label: "Vòng + chữ thập + chấm", code: "0;P;h;1;d;1;z;2;0t;2;0l;4;0o;8;0a;1;1b;0;rb;1;rr;8;rt;2;ra;0.9" },
    { id: "shotgun", label: "Vòng rộng", code: "0;P;h;1;d;1;z;2;0b;0;1b;0;rb;1;rr;16;rt;2;ra;0.85" },
];
function _shape(style) { const t = _copy(style); t.color = DEFAULT.color; return encode(t); }
// The preset a style is (any colour), "" for none
function presetOf(style) {
    if (!style) return "";
    const k = _shape(style);
    const p = PRESETS.find(x => _shape(parse(x.code)) === k);
    return p ? p.id : "";
}
// The code of a preset's shape in the current colour (an unknown preset: the current code)
function applyPreset(style, id) {
    const p = PRESETS.find(x => x.id === id);
    if (!p) return encode(style);
    const t = parse(p.code);
    t.color = style ? style.color : DEFAULT.color;
    return encode(t);
}
// A copy with one field set ("inner.length"…); not split, the vertical arms follow the length
function withValue(style, path, value) {
    const t = _copy(style || DEFAULT);
    _set(t, path, value);
    for (const set of ["inner", "outer"]) if (!t[set].split) t[set].vlength = t[set].length;
    return t;
}

// Shown: turned on, and (not "only in games", or a game running — GameMode, or a game the Game HUD follows)
// The screen it is drawn on: the focused one when a window is fullscreen there, else a screen with a
// fullscreen window (the game: a click on another monitor's Discord no longer moves it off the game —
// audit 10 R3#12), else the focused one, else the first. fullscreenOn: (name) → bool
function outputFor(names, focused, fullscreenOn) {
    const l = names || [], fs = typeof fullscreenOn === "function" ? fullscreenOn : () => false;
    const has = n => !!n && l.indexOf(n) >= 0;
    if (has(focused) && fs(focused)) return focused;
    const game = l.find(n => fs(n));
    if (game) return game;
    if (has(focused)) return focused;
    return l.length ? l[0] : "";
}
function shown(cfg, game) { return !!(cfg && cfg.enabled === true) && (cfg.auto !== true || !!game); }

if (typeof module !== "undefined") module.exports = { COLORS, DEFAULT, parse, encode, rects, extent, outputFor, shown, PRESETS, presetOf, applyPreset, withValue };
