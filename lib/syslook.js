// System look (GTK/icon/cursor themes, fonts) helpers for Settings.

// the icon theme the shell writes when a secondary icon set fills the primary's gaps
const ICON_WRAPPER = "sell-icons";

function parseLook(text) {
    const out = { gtk: [], icon: [], cursor: [] };
    for (const line of String(text).split("\n")) {
        const i = line.indexOf("\t");
        if (i <= 0) continue;
        const k = line.slice(0, i), v = line.slice(i + 1).trim();
        if (!v || !out[k] || out[k].indexOf(v) >= 0 || v === ICON_WRAPPER) continue;
        out[k].push(v);
    }
    for (const k in out) out[k].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
    return out;
}

// font families worth offering for text: no bitmap (.pcf), PostScript symbol/dingbat, icon or emoji fonts
const NOT_TEXT_FONT = /\.pcf$|^D050000L$|^(Standard Symbols|Symbol|Webdings|Wingdings|Dingbats|Material|Noto Color Emoji|Symbols)\b/i;
// bitmap: families `fc-list :scalable=false family` names (a bitmap font with a plain name passes
// NOT_TEXT_FONT; Qt warns drawing its sample) — audit 6 R1#L1
function usableFonts(list, bitmap) {
    const out = [], skip = bitmap || [];
    for (const f of list) if (!NOT_TEXT_FONT.test(f) && skip.indexOf(f) < 0 && out.indexOf(f) < 0) out.push(f);
    return out;
}
// fc-list's "family" lines: one or more names, comma separated
function familyLines(text) {
    const out = [];
    for (const line of String(text || "").split("\n")) for (const n of line.split(",")) { const t = n.trim(); if (t && out.indexOf(t) < 0) out.push(t); }
    return out;
}

function unquote(s) {
    return String(s).trim().replace(/^uint32\s+/, "").replace(/^'(.*)'$/, "$1");
}

function splitFont(s) {
    const t = unquote(s);
    const m = /^(.*\S)\s+(\d+(?:\.\d+)?)$/.exec(t);
    return m ? { family: m[1], size: Number(m[2]) } : { family: t, size: 11 };
}

function joinFont(family, size) {
    return String(family).trim() + " " + (Math.round(Number(size) * 2) / 2);
}

// Icon themes: a primary, and an optional secondary used for icons the primary lacks. With a
// secondary, apps get a small wrapper theme that inherits primary → secondary → hicolor.
function iconTheme(primary, secondary) {
    if (!primary) return secondary || "";
    return secondary && secondary !== primary ? ICON_WRAPPER : primary;
}
// GTK skips a theme without Directories (and then never follows its Inherits): one empty
// scalable directory is enough.
function iconIndex(primary, secondary) {
    return "[Icon Theme]\nName=" + ICON_WRAPPER + "\nComment=" + [primary, secondary].filter(x => x).join(" + ")
        + "\nInherits=" + [primary, secondary, "hicolor"].filter(x => x).join(",")
        + "\nDirectories=scalable\n\n[scalable]\nSize=48\nMinSize=1\nMaxSize=512\nType=Scalable\n";
}
// scripts/icon-samples.sh lines "<theme>\t<icon>\t<path>"
function parseSamples(text) {
    const out = {};
    for (const line of String(text).split("\n")) {
        const f = line.split("\t");
        if (f.length !== 3 || !f[0] || !f[2]) continue;
        (out[f[0]] = out[f[0]] || {})[f[1]] = f[2];
    }
    return out;
}

// The themes the shell has to look icons up in by itself, [] = none. Quickshell keeps the icon theme it
// started with (started); now = the system's, undefined before it is read; picked = chosen since the
// start (the wrapper keeps its name when only the fallback changed). Another tool's theme is left alone.
function liveIcons(started, now, primary, secondary, picked) {
    const name = iconTheme(primary, secondary);
    if (!name || now !== name || (name === started && !(picked && name === ICON_WRAPPER))) return [];
    return [primary, secondary].filter((x, i, a) => x && a.indexOf(x) === i);
}
// scripts/icon-index.sh lines "<icon>\t<file>" → { icon: file }; iconFile: its url, "" = not there
function parseIconIndex(text) {
    const out = {};
    for (const line of String(text).split("\n")) {
        const i = line.indexOf("\t");
        if (i > 0 && i < line.length - 1) out[line.slice(0, i)] = line.slice(i + 1);
    }
    return out;
}
function iconFile(files, name) {
    const n = String(name ?? "").replace(/^image:\/\/icon\//, "");
    if (!n || !Object.prototype.hasOwnProperty.call(files, n)) return "";
    return "file://" + files[n].split("/").map(encodeURIComponent).join("/");
}

// An Icon= that is a file (absolute path or file://): drawn only once it is known to be there — a missing one
// (hplip's hp-uiscan.desktop) drew nothing and logged a WARN each time (audit 11 R3#10). known: path → bool
// (services/Icons.qml asks with test -r, once per path). "" not a file · "ask" · "file" · "fallback"
function absPath(name) { const p = String(name ?? "").replace(/^file:\/\//, ""); return p.startsWith("/") ? p : ""; }
function absIcon(name, known) {
    const p = absPath(name);
    if (!p) return "";
    const k = known ? known[p] : undefined;
    return k === true ? "file" : k === false ? "fallback" : "ask";
}
// "1 <path>" / "0 <path>" lines → { path: bool }
function parseExists(text) {
    const out = {};
    for (const l of String(text ?? "").split("\n")) { const m = /^([01]) (\/.*)$/.exec(l); if (m) out[m[2]] = m[1] === "1"; }
    return out;
}

// The shell's default icons (packages/required.txt: tela-circle-icon-theme-standard + -dracula).
const DEFAULT_ICONS = { primary: "Tela-circle-dark", secondary: "Tela-circle-dracula" };
const STOCK_ICONS = ["", "Adwaita", "hicolor", "default"];
// Apply them? Only once — the user never picked icons in the shell (userPrimary undefined: the key is
// not in config.json; setIcons writes it) — and only over a stock theme (a system theme someone chose
// stays), and only what is installed. → { primary, secondary } or null
function defaultIcons(userPrimary, current, installed) {
    if (userPrimary !== undefined || STOCK_ICONS.indexOf(current || "") < 0) return null;
    if (installed.indexOf(DEFAULT_ICONS.primary) < 0) return null;
    return { primary: DEFAULT_ICONS.primary, secondary: installed.indexOf(DEFAULT_ICONS.secondary) >= 0 ? DEFAULT_ICONS.secondary : "" };
}

// A gsettings read (read: key → value) answered after the shell set some keys itself: those set after
// the read was asked for (setAt: key → ms, startedAt: when the read was asked, ms — not when its process started) keep the shell's value — the read may predate the set
// (the default icons on a clean install: the old theme came back, the shell kept the old icons)
function mergeRead(read, cur, setAt, startedAt) {
    const out = Object.assign({}, read);
    for (const k in setAt) if (setAt[k] >= startedAt && cur[k] !== undefined) out[k] = cur[k];
    return out;
}

if (typeof module !== "undefined") module.exports = { mergeRead, DEFAULT_ICONS, defaultIcons, usableFonts, familyLines, parseLook, unquote, splitFont, joinFont, ICON_WRAPPER, iconTheme, iconIndex, parseSamples, liveIcons, parseIconIndex, iconFile, absPath, absIcon, parseExists };
