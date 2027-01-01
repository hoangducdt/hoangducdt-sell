const POSITIONS = ["left", "center", "right"];
const CLOCKS = ["large", "stacked", "minimal", "none"];
const BACKGROUNDS = ["wallpaper", "file", "default", "color"];
const DEFAULT_BG = "default.mp4";
const BUTTONS = ["power", "reboot", "suspend", "session", "keyboard"];

const DEFAULTS = {
    background: "wallpaper",
    file: "",
    dim: 0.35,
    position: "center",
    clock: "large",
    buttons: { power: true, reboot: true, suspend: true, session: true, keyboard: false },
    layout: null
};

function normalize(o) {
    o = o || {};
    const b = o.buttons || {};
    const buttons = {};
    for (const k of BUTTONS) buttons[k] = typeof b[k] === "boolean" ? b[k] : DEFAULTS.buttons[k];
    const dim = Number(o.dim);
    return {
        background: BACKGROUNDS.indexOf(o.background) >= 0 ? o.background : DEFAULTS.background,
        file: typeof o.file === "string" ? o.file : "",
        dim: isFinite(dim) && o.dim !== null && o.dim !== "" ? Math.min(0.8, Math.max(0, dim)) : DEFAULTS.dim,
        position: POSITIONS.indexOf(o.position) >= 0 ? o.position : DEFAULTS.position,
        clock: CLOCKS.indexOf(o.clock) >= 0 ? o.clock : DEFAULTS.clock,
        buttons,
        layout: o.layout && typeof o.layout === "object" ? o.layout : null
    };
}

function _ext(p) {
    const n = p.slice(p.lastIndexOf("/") + 1), i = n.lastIndexOf(".");
    return i > 0 ? n.slice(i + 1).toLowerCase() : "";
}

function backgroundSource(opts, wallpaper, wallKind, fileKind) {
    const o = normalize(opts);
    if (o.background === "color") return { src: "", kind: "color", name: "" };
    const src = o.background === "wallpaper" ? (wallpaper || "") : o.background === "file" ? o.file : "";
    const kind = o.background === "wallpaper" ? wallKind : o.background === "file" ? fileKind : null;
    if (!src || (kind !== "image" && kind !== "video")) return { src: "", kind: "video", name: DEFAULT_BG };
    return { src, kind, name: "background." + _ext(src) };
}

const SHOWN = ["style", "mode", "colorSource", "preset", "customColor", "userThemes", "scale", "density", "font", "language", "transparency", "highContrast", "reduceMotion", "animScale"];
const LOOK_DIR = "/var/lib/sell-login-look";

function _sorted(v) {
    if (Array.isArray(v)) return v.map(_sorted);
    if (!v || typeof v !== "object") return v;
    const out = {};
    for (const k of Object.keys(v).sort()) out[k] = _sorted(v[k]);
    return out;
}
function _parse(text) {
    try { const o = JSON.parse(text); return o && typeof o === "object" ? o : null; } catch (e) { return null; }
}
function _seen(config, background) {
    const appearance = config.appearance || {}, out = {};
    for (const k of SHOWN) if (appearance[k] !== undefined) out[k] = appearance[k];
    const o = normalize(config.sddm);
    return JSON.stringify(_sorted({ out, hour12: (config.time || {}).hour12, background: background || o.background,
        dim: o.dim, position: o.position, clock: o.clock, buttons: o.buttons, layout: o.layout }));
}
function backgroundCheck(name, src, dir) {
    return name && src ? ["cmp", "-s", "--", (dir || LOOK_DIR) + "/" + name, src] : [];
}
function pending(installedConfig, installedColors, user, colors, backgroundName) {
    const have = _parse(installedConfig), tint = _parse(installedColors);
    if (!have) return false;
    const file = String((have.sddm || {}).file || "");
    const name = file.indexOf(LOOK_DIR + "/") === 0 ? file.slice(LOOK_DIR.length + 1) : "";
    if (_seen(have, name) !== _seen(user || {}, backgroundName)) return true;
    return tint !== null && !!colors && JSON.stringify(_sorted(tint)) !== JSON.stringify(_sorted(colors));
}

if (typeof module !== "undefined") module.exports = { DEFAULT_BG, POSITIONS, CLOCKS, BACKGROUNDS, BUTTONS, DEFAULTS, SHOWN, LOOK_DIR, normalize, backgroundSource, backgroundCheck, pending };
