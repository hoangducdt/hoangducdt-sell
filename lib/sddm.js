const THEME = "hoangducdt";
const POSITIONS = ["left", "center", "right"];
const CLOCKS = ["large", "stacked", "minimal", "none"];
const BACKGROUNDS = ["wallpaper", "file", "default", "color"];
const DEFAULT_BG = "default.mp4";
const BUTTONS = ["power", "reboot", "suspend", "session", "keyboard"];
const COLOR_KEYS = ["primary", "onPrimary", "surface", "surfaceContainer", "onSurface", "onSurfaceVariant", "outline", "error",
    "secondary", "tertiary", "deskPrimary", "deskOnPrimary", "deskSecondary", "deskTertiary", "deskOnSurface", "deskOnSurfaceVariant", "deskOutline", "deskSurface"];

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

function _clean(v) {
    const t = String(v === undefined || v === null ? "" : v).replace(/[\r\n[\]]/g, "");
    return '"' + t.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
}

function userConf(opts, bg, colors, extra) {
    const o = normalize(opts);
    colors = colors || {};
    extra = extra || {};
    const kv = [
        ["background", bg && bg.name || ""],
        ["backgroundType", bg && bg.kind || "color"],
        ["dim", o.dim],
        ["position", o.position],
        ["clock", o.clock],
        ["showPower", o.buttons.power],
        ["showReboot", o.buttons.reboot],
        ["showSuspend", o.buttons.suspend],
        ["showSession", o.buttons.session],
        ["showKeyboard", o.buttons.keyboard],
        ["font", extra.font || ""],
        ["language", extra.language || "vi"],
        ["hour12", !!extra.hour12],
        ["radius", Math.round(Number(extra.radius) || 16)],
        ["radiusLarge", Math.round(Number(extra.radiusLarge) || 16)],
        ["fontSmall", Math.round(Number(extra.fontSmall) || 11)],
        ["fontLarger", Math.round(Number(extra.fontLarger) || 15)],
        ["light", !!extra.light],
        ["layout", extra.layout || ""],
        ["numlock", !!extra.numlock],
        ["preview", !!extra.preview]
    ];
    for (const k of COLOR_KEYS) kv.push([k, colors[k] || ""]);
    return "# Written by Hoàng Đức Sell (Settings → Login). Edit there; changes here are overwritten.\n[General]\n"
        + kv.map(([k, v]) => k + "=" + _clean(v)).join("\n") + "\n";
}

function effectiveTheme(files) { return _decide(files).current; }
function _decide(files) {
    let cur = "", winner = "";
    for (const f of files || []) {
        let sec = "";
        for (const raw of String(f.text).split("\n")) {
            const l = raw.trim();
            if (!l || l[0] === "#" || l[0] === ";") continue;
            const s = /^\[(.+)\]$/.exec(l);
            if (s) { sec = s[1].trim(); continue; }
            const kv = /^Current\s*=\s*(.*)$/.exec(l);
            if (kv && sec === "Theme") { cur = kv[1].trim(); winner = f.path; }
        }
    }
    return { current: cur, winner };
}

function parseStatus(out) {
    const files = [], flags = {}, inst = { text: "" };
    let cur = null;
    for (const l of String(out).split("\n")) {
        if (l.startsWith("file\t")) { cur = { path: l.slice(5), text: "" }; files.push(cur); continue; }
        if (l.startsWith("flag\t")) { flags[l.slice(5).trim()] = true; cur = null; continue; }
        if (l === "installedconf") { cur = inst; continue; }
        if (cur) cur.text += l + "\n";
    }
    const d = _decide(files);
    return {
        current: d.current,
        winner: d.winner,
        installed: !!flags.installed,
        ours: files.some(f => /\/hoangducdt\.conf$/.test(f.path)),
        vkb: !!flags.vkb,
        installedConf: inst.text
    };
}

function _confKeys(text) {
    const o = {};
    let sec = "";
    for (const raw of String(text || "").split("\n")) {
        const l = raw.trim(), s = /^\[(.+)\]$/.exec(l);
        if (s) { sec = s[1]; continue; }
        const kv = /^([A-Za-z0-9_]+)=(.*)$/.exec(l);
        if (kv && sec === "General") o[kv[1]] = kv[2];
    }
    return o;
}
function pending(installedText, wantedText) {
    const have = _confKeys(installedText), want = _confKeys(wantedText);
    if (!Object.keys(have).length) return false;
    return Object.keys(want).some(k => k !== "preview" && have[k] !== want[k]);
}

function resultOf(what, code) {
    if (code === 0) return { kind: what === "restore" ? "restored" : what === "install" ? "installed" : "done", ok: true };
    if (code === 126) return { kind: "cancelled", ok: false };
    if (code === 127 && what !== "stage") return { kind: "denied", ok: false };
    return { kind: "error", ok: false };
}

if (typeof module !== "undefined") module.exports = { DEFAULT_BG, THEME, POSITIONS, CLOCKS, BACKGROUNDS, BUTTONS, COLOR_KEYS, DEFAULTS, normalize, backgroundSource, userConf, effectiveTheme, parseStatus, pending, resultOf };
