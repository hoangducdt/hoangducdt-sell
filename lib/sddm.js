// Login screen (SDDM theme "hoangducdt"): options → theme.conf.user, the system config
// that selects the theme, and reading which theme SDDM will actually use.
// The greeter runs as the sddm user and can't read ~, so every value (colours, font,
// background file) is copied into the theme directory by scripts/sddm-install.sh.

const THEME = "hoangducdt";
const POSITIONS = ["left", "center", "right"];
const CLOCKS = ["large", "stacked", "minimal", "none"];
const BACKGROUNDS = ["wallpaper", "file", "default", "color"];
// the theme's own background video (sddm/hoangducdt/default.mp4): the "default" choice, and what
// is shown when the wallpaper / file picked can't be used
const DEFAULT_BG = "default.mp4";
const BUTTONS = ["power", "reboot", "suspend", "session", "keyboard"];
// (secondary / tertiary and the desk palette: the desktop widgets' colours — text straight on the background keeps
// the dark palette in light mode, Theme.deskColors — so the login screen draws them as the lock screen does)
const COLOR_KEYS = ["primary", "onPrimary", "surface", "surfaceContainer", "onSurface", "onSurfaceVariant", "outline", "error",
    "secondary", "tertiary", "deskPrimary", "deskOnPrimary", "deskSecondary", "deskTertiary", "deskOnSurface", "deskOnSurfaceVariant", "deskOutline"];

const DEFAULTS = {
    background: "wallpaper",   // wallpaper (current shell wallpaper) | file | color
    file: "",                  // image or video, when background = "file"
    dim: 0.35,                 // dark veil over the background (0..0.8)
    position: "center",        // login card: left | center | right
    clock: "large",            // large | stacked | minimal | none
    buttons: { power: true, reboot: true, suspend: true, session: true, keyboard: false },
    layout: null               // widget layout (sddm/hoangducdt/layout.js); null = from position + clock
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
        // widget layout (sddm/hoangducdt/layout.js); null = from position + clock
        layout: o.layout && typeof o.layout === "object" ? o.layout : null
    };
}

function _ext(p) {
    const n = p.slice(p.lastIndexOf("/") + 1), i = n.lastIndexOf(".");
    return i > 0 ? n.slice(i + 1).toLowerCase() : "";
}

// Which file to copy into the theme and under what name. `wallKind`/`fileKind` are
// wallpaper.js kind() results ("image" | "video" | null) for the two candidate paths.
function backgroundSource(opts, wallpaper, wallKind, fileKind) {
    const o = normalize(opts);
    if (o.background === "color") return { src: "", kind: "color", name: "" };
    const src = o.background === "wallpaper" ? (wallpaper || "") : o.background === "file" ? o.file : "";
    const kind = o.background === "wallpaper" ? wallKind : o.background === "file" ? fileKind : null;
    if (!src || (kind !== "image" && kind !== "video")) return { src: "", kind: "video", name: DEFAULT_BG };
    return { src, kind, name: "background." + _ext(src) };
}

// One line, quoted: Qt's settings reader would split an unquoted "a, b" into a list and
// cut at ';'. Inside quotes only '\\' and '"' need escaping.
function _clean(v) {
    const t = String(v === undefined || v === null ? "" : v).replace(/[\r\n[\]]/g, "");
    return '"' + t.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
}

// theme.conf.user text. bg = backgroundSource(); colors = { primary, … } hex strings;
// extra = { font, language, hour12, radius, radiusLarge, fontSmall, fontLarger, light (the shell's look, for
// the desktop widgets), layout (layout.js encode()), preview (staged for the
// test-mode preview: ✕/Esc close it, logging in only says so) }.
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
        ["numlock", !!extra.numlock],          // weston (the greeter's compositor) NumLock: sddm-install.sh
        ["preview", !!extra.preview]
    ];
    for (const k of COLOR_KEYS) kv.push([k, colors[k] || ""]);
    return "# Written by Hoàng Đức Sell (Settings → Login). Edit there; changes here are overwritten.\n[General]\n"
        + kv.map(([k, v]) => k + "=" + _clean(v)).join("\n") + "\n";
}

// files = [{ path, text }] in SDDM's read order; the last [Theme] Current= wins.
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

// `sddm-install.sh status` output: "file\t<path>" then that file's lines; "flag\t<name>";
// "installedconf" then the installed theme.conf.user.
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
        winner: d.winner,         // the file whose Current= SDDM ends up using
        installed: !!flags.installed,
        ours: files.some(f => /\/hoangducdt\.conf$/.test(f.path)),
        vkb: !!flags.vkb,
        installedConf: inst.text
    };
}

// [General] key → value of a theme.conf.user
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
// The installed theme was applied with other settings than Apply would write now (preview aside; keys
// sddm-install.sh adds itself, like fontFile, aside). Nothing installed → false.
function pending(installedText, wantedText) {
    const have = _confKeys(installedText), want = _confKeys(wantedText);
    if (!Object.keys(have).length) return false;
    return Object.keys(want).some(k => k !== "preview" && have[k] !== want[k]);
}

// Outcome of a LoginTheme step from its exit code. pkexec: 126 = dialog dismissed,
// 127 = not authorized / no agent; -1 = the process failed to start.
function resultOf(what, code) {
    if (code === 0) return { kind: what === "restore" ? "restored" : what === "install" ? "installed" : "done", ok: true };
    if (code === 126) return { kind: "cancelled", ok: false };
    if (code === 127 && what !== "stage") return { kind: "denied", ok: false };
    return { kind: "error", ok: false };
}

if (typeof module !== "undefined") module.exports = { DEFAULT_BG, THEME, POSITIONS, CLOCKS, BACKGROUNDS, BUTTONS, COLOR_KEYS, DEFAULTS, normalize, backgroundSource, userConf, effectiveTheme, parseStatus, pending, resultOf };
