// 6.15.1: the shell's colours in VS Code and Firefox / Zen (services/ThemeExport.qml), both off by default
// (they edit files of the user's own, through scripts/app-cfg-write.sh: backup, symlink kept).
//  - VS Code (Code, VSCodium, Code - OSS): settings.json is JSONC (comments, trailing commas). Only the
//    value of "workbench.colorCustomizations" is rewritten — the shell's keys merged into it, the user's
//    own kept; the rest of the file (its comments too) stays byte for byte. Off: the keys the shell wrote
//    last (`prev`, kept in the state folder) and that still hold that value are taken out.
//  - Firefox / Zen: every profile in profiles.ini (inside its root only) gets chrome/sell-colors.css (the
//    shell's), one @import line in chrome/userChrome.css and the pref that lets Firefox read it in user.js.

const VSKEY = "workbench.colorCustomizations";

// ---- JSONC ----
function _ws(c) { return c === " " || c === "\t" || c === "\n" || c === "\r"; }
// index of the next character that is not white space or a comment
function _skip(t, i) {
    for (;;) {
        while (i < t.length && _ws(t[i])) i++;
        if (t[i] === "/" && t[i + 1] === "/") { while (i < t.length && t[i] !== "\n") i++; continue; }
        if (t[i] === "/" && t[i + 1] === "*") { const e = t.indexOf("*/", i + 2); i = e < 0 ? t.length : e + 2; continue; }
        return i;
    }
}
function _strEnd(t, i) {           // t[i] === '"' → index after the closing quote
    for (let j = i + 1; j < t.length; j++) {
        if (t[j] === "\\") { j++; continue; }
        if (t[j] === '"') return j + 1;
    }
    return -1;
}
function _valEnd(t, i) {
    if (t[i] === '"') return _strEnd(t, i);
    if (t[i] === "{" || t[i] === "[") {
        let depth = 0;
        for (let j = i; j < t.length;) {
            const c = t[j];
            if (c === '"') { j = _strEnd(t, j); if (j < 0) return -1; continue; }
            if (c === "/" && (t[j + 1] === "/" || t[j + 1] === "*")) { j = _skip(t, j); continue; }
            if (c === "{" || c === "[") depth++;
            else if (c === "}" || c === "]") { depth--; if (depth === 0) return j + 1; }
            j++;
        }
        return -1;
    }
    let j = i;
    while (j < t.length && !/[,}\]\s/]/.test(t[j])) j++;
    return j > i ? j : -1;
}
// the top-level object: { open, close, members: [{ key, kStart, vStart, vEnd }] } or null
function _scan(t) {
    let i = _skip(t, 0);
    if (t[i] !== "{") return null;
    const open = i, members = [];
    i = _skip(t, i + 1);
    while (t[i] !== "}") {
        if (t[i] !== '"') return null;
        const kEnd = _strEnd(t, i);
        if (kEnd < 0) return null;
        let key;
        try { key = JSON.parse(t.slice(i, kEnd)); } catch (e) { return null; }
        const kStart = i;
        i = _skip(t, kEnd);
        if (t[i] !== ":") return null;
        const vStart = _skip(t, i + 1), vEnd = _valEnd(t, vStart);
        if (vEnd < 0) return null;
        members.push({ key, kStart, vStart, vEnd });
        i = _skip(t, vEnd);
        if (t[i] === ",") i = _skip(t, i + 1);
        else if (t[i] !== "}") return null;
    }
    return { open, close: i, members };
}
// JSONC → JSON text (comments and trailing commas out; strings untouched)
function stripJsonc(t) {
    let out = "";
    for (let i = 0; i < t.length;) {
        const c = t[i];
        if (c === '"') { const e = _strEnd(t, i); out += t.slice(i, e < 0 ? t.length : e); i = e < 0 ? t.length : e; continue; }
        if (c === "/" && (t[i + 1] === "/" || t[i + 1] === "*")) { const j = _skip(t, i); out += " "; i = j; continue; }
        if (c === ",") { const j = _skip(t, i + 1); if (t[j] === "}" || t[j] === "]") { i++; continue; } }
        out += c; i++;
    }
    return out;
}

// ---- VS Code ----
function vscodeColors(p) {
    const m = {
        "editor.background": p.m3surface, "editor.foreground": p.m3onSurface,
        "editorCursor.foreground": p.m3primary, "editor.selectionBackground": p.m3secondaryContainer,
        "editorWidget.background": p.m3surfaceContainerHigh, "editorGroupHeader.tabsBackground": p.m3surfaceContainerLow,
        "sideBar.background": p.m3surfaceContainerLow, "sideBar.foreground": p.m3onSurfaceVariant,
        "activityBar.background": p.m3surfaceContainer, "activityBar.foreground": p.m3onSurface,
        "activityBarBadge.background": p.m3primary, "activityBarBadge.foreground": p.m3onPrimary,
        "titleBar.activeBackground": p.m3surfaceContainer, "titleBar.activeForeground": p.m3onSurface,
        "statusBar.background": p.m3surfaceContainer, "statusBar.foreground": p.m3onSurfaceVariant,
        "tab.activeBackground": p.m3surface, "tab.activeForeground": p.m3onSurface, "tab.inactiveBackground": p.m3surfaceContainerLow,
        "panel.background": p.m3surfaceContainerLow, "panel.border": p.m3outlineVariant,
        "terminal.background": p.m3surface, "terminal.foreground": p.m3onSurface,
        "focusBorder": p.m3primary, "button.background": p.m3primary, "button.foreground": p.m3onPrimary,
        "list.activeSelectionBackground": p.m3secondaryContainer, "list.activeSelectionForeground": p.m3onSecondaryContainer,
        "input.background": p.m3surfaceContainerHigh, "dropdown.background": p.m3surfaceContainerHigh,
        "textLink.foreground": p.m3primary, "errorForeground": p.m3error
    };
    const out = {};
    for (const k of Object.keys(m)) if (typeof m[k] === "string" && /^#[0-9a-fA-F]{6}$/.test(m[k])) out[k] = m[k].toLowerCase();
    return out;
}

function _indentOf(t, i) {
    const ls = t.lastIndexOf("\n", i - 1) + 1;
    const m = /^[ \t]*/.exec(t.slice(ls, i));
    return m ? m[0] : "";
}
function _json(v, indent) { return JSON.stringify(v, null, 4).split("\n").join("\n" + indent); }
function _same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

// settings.json text, the colours to put in (null: export off), what the shell wrote last (null: none)
// → the new text (the same text: nothing to do) or null (not a file it can edit safely)
function vscodeApply(text, colors, prev) {
    const t = String(text || "");
    if (!t.trim()) return colors ? JSON.stringify({ [VSKEY]: colors }, null, 4) + "\n" : t;
    let obj;
    try { obj = JSON.parse(stripJsonc(t)); } catch (e) { return null; }
    const s = _scan(t);
    if (!s || !obj || typeof obj !== "object" || Array.isArray(obj)) return null;
    const cur = obj[VSKEY];
    if (cur !== undefined && (cur === null || typeof cur !== "object" || Array.isArray(cur))) return null;
    let next;
    if (colors) next = Object.assign({}, cur || {}, colors);
    else {
        if (!cur || !prev) return t;
        next = {};
        for (const k of Object.keys(cur)) if (!(prev[k] !== undefined && cur[k] === prev[k])) next[k] = cur[k];
    }
    if (cur && _same(cur, next)) return t;
    const m = s.members.filter(x => x.key === VSKEY).pop();
    if (m && !Object.keys(next).length) {
        // the whole entry out, with its comma
        const after = _skip(t, m.vEnd);
        if (t[after] === ",") return t.slice(0, m.kStart) + t.slice(_skip(t, after + 1));
        let b = m.kStart - 1;
        while (b > s.open && _ws(t[b])) b--;
        return t[b] === "," ? t.slice(0, b) + t.slice(m.vEnd) : t.slice(0, m.kStart) + t.slice(m.vEnd);
    }
    if (m) return t.slice(0, m.vStart) + _json(next, _indentOf(t, m.kStart)) + t.slice(m.vEnd);
    if (!Object.keys(next).length) return t;
    // a new entry after the last member (its comma added if there is none)
    const last = s.members[s.members.length - 1];
    const ind = last ? _indentOf(t, last.kStart) : "    ";
    const entry = "\n" + ind + JSON.stringify(VSKEY) + ": " + _json(next, ind);
    if (!last) return t.slice(0, s.open + 1) + entry + "\n" + t.slice(s.open + 1);
    const after = _skip(t, last.vEnd);
    if (t[after] === ",") return t.slice(0, after + 1) + entry + t.slice(after + 1);
    return t.slice(0, last.vEnd) + "," + entry + t.slice(last.vEnd);
}

// ---- Firefox / Zen ----
function roots(home, configHome) {
    return [home + "/.mozilla/firefox", configHome + "/mozilla/firefox", home + "/.zen", configHome + "/zen"];
}
// profiles.ini → the profile folders inside `base`
function profiles(ini, base) {
    const out = [];
    let sec = null;
    const flush = () => {
        if (!sec || !/^Profile\d+$/.test(sec.name) || !sec.Path) return;
        const p = sec.IsRelative === "0" ? sec.Path : base + "/" + sec.Path;
        if (p.split("/").some(x => x === ".." || x === ".") || /[\n\r]/.test(p)) return;
        if (p.indexOf(base + "/") !== 0 || out.indexOf(p) >= 0) return;
        out.push(p);
    };
    for (const raw of String(ini || "").split("\n")) {
        const l = raw.trim();
        const h = /^\[(.+)\]$/.exec(l);
        if (h) { flush(); sec = { name: h[1] }; continue; }
        const kv = /^([A-Za-z]+)=(.*)$/.exec(l);
        if (kv && sec) sec[kv[1]] = kv[2];
    }
    flush();
    return out;
}

// `for r in roots: echo "@root $r"; cat $r/profiles.ini` → every profile folder
const LIST_SH = 'for r in "$@"; do [ -f "$r/profiles.ini" ] && { printf "@root %s\\n" "$r"; cat "$r/profiles.ini"; echo; }; done; true';
function profilesFrom(text) {
    const out = [];
    const parts = String(text || "").split(/^@root (.+)$/m);
    for (let i = 1; i + 1 < parts.length; i += 2)
        for (const p of profiles(parts[i + 1], parts[i].trim())) if (out.indexOf(p) < 0) out.push(p);
    return out;
}
// the shell's sell-colors.css (stdin) into <profile>/chrome of every profile given
const CSS_SH = 'css="$(cat)"; for d in "$@"; do mkdir -p "$d/chrome" && printf "%s\\n" "$css" > "$d/chrome/sell-colors.css.tmp" && mv -f "$d/chrome/sell-colors.css.tmp" "$d/chrome/sell-colors.css"; done';

const IMPORT = '@import "sell-colors.css"; /* hoangducdt */';
// userChrome.css with the @import first (after @charset) or, off, without it
function chromeImport(css, on) {
    const lines = String(css || "").split("\n").filter(l => l.trim() !== IMPORT);
    let t = lines.join("\n");
    if (!on) return t;
    if (/^@charset[^\n]*\n/.test(t)) return t.replace(/^(@charset[^\n]*\n)/, "$1" + IMPORT + "\n");
    return IMPORT + "\n" + t;
}

const PREF = 'user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);';
function userJs(js) {
    const t = String(js || "");
    if (/toolkit\.legacyUserProfileCustomizations\.stylesheets"\s*,\s*true/.test(t)) return t;
    return (t && !t.endsWith("\n") ? t + "\n" : t) + PREF + " // hoangducdt: userChrome.css\n";
}

function firefoxCss(p) {
    const v = {
        "--lwt-accent-color": p.m3surface, "--lwt-text-color": p.m3onSurface,
        "--toolbar-bgcolor": p.m3surfaceContainer, "--toolbar-color": p.m3onSurface,
        "--tab-selected-bgcolor": p.m3surfaceContainerHigh, "--tab-selected-textcolor": p.m3onSurface,
        "--toolbar-field-background-color": p.m3surfaceContainerLow, "--toolbar-field-color": p.m3onSurface,
        "--toolbar-field-focus-background-color": p.m3surfaceContainerHigh, "--toolbar-field-focus-border-color": p.m3primary,
        "--urlbar-box-bgcolor": p.m3surfaceContainerHigh, "--toolbarbutton-icon-fill": p.m3onSurfaceVariant,
        "--arrowpanel-background": p.m3surfaceContainerHigh, "--arrowpanel-color": p.m3onSurface, "--arrowpanel-border-color": p.m3outlineVariant,
        "--sidebar-background-color": p.m3surfaceContainerLow, "--sidebar-text-color": p.m3onSurface,
        "--focus-outline-color": p.m3primary,
        "--zen-primary-color": p.m3primary, "--zen-main-browser-background": p.m3surface
    };
    const body = Object.keys(v).filter(k => typeof v[k] === "string").map(k => "    " + k + ": " + v[k] + " !important;").join("\n");
    return "/* Generated by hoangducdt — do not edit (Settings → Appearance). */\n:root {\n" + body + "\n}\n"
        + "#navigator-toolbox, #TabsToolbar { background-color: var(--lwt-accent-color) !important; }\n";
}

// The colours the shell wrote last, per VS Code variant (audit 10 R1#12: one for all three — the first
// variant to finish turning them off cleared it, the others kept the shell's colours for ever).
// Saved as { variants: { vscode: {…} | null, … } }; the older one-for-all form (the colours alone)
// is read as the same for every variant.
const VSKINDS = ["vscode", "vscodium", "code-oss"];
function vscodePrevFor(prev, kind) {
    if (!prev || typeof prev !== "object") return null;
    if (prev.variants && typeof prev.variants === "object") return prev.variants[kind] ?? null;
    return prev;
}
function vscodePrevSet(prev, kind, now) {
    const v = {};
    for (const k of VSKINDS) v[k] = vscodePrevFor(prev, k);
    v[kind] = now ?? null;
    return { variants: v };
}
function vscodePrevAny(prev) { return VSKINDS.some(k => !!vscodePrevFor(prev, k)); }

if (typeof module !== "undefined") module.exports = { VSKINDS, vscodePrevFor, vscodePrevSet, vscodePrevAny, VSKEY, stripJsonc, vscodeColors, vscodeApply, roots, profiles, profilesFrom, LIST_SH, CSS_SH, chromeImport, userJs, firefoxCss, IMPORT };
