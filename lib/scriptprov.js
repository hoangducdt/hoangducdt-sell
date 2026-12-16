// 6.66.1: launcher search providers added by the user's scripts (config launcher.scriptProviders):
// [{ prefix, label, icon, command, run }]. Typing the prefix runs `sh -c command sh <term>` (the term is
// $1, never put inside the command text); each output line is a row "title<TAB>subtitle<TAB>value<TAB>icon"
// (all but the title optional). Enter runs `run` with the value as $1, or copies the value when run is empty.
// The mode of one is "script:<prefix>": turned off / ordered with the built-in ones (lib/launcher.js).

const MAX = 20;          // providers
const MAX_TEXT = 200;    // characters of a title / subtitle shown
const ICON = "extension";

function _str(x) { return typeof x === "string" ? x : ""; }
function _short(c) { const t = String(c).trim().replace(/\s+/g, " "); return t.length > 40 ? t.slice(0, 39) + "…" : t; }   // (no label: the command)
function _icon(x) { return /^[a-z0-9_]{1,40}$/.test(_str(x)) ? x : ""; }

// why an entry can't be used: "" | "prefix" (not one ASCII punctuation character) | "builtin"
// (a built-in prefix, or "/") | "command" (empty) | "duplicate" (an earlier entry has the prefix)
function problem(e, all, builtins) {
    if (!e || typeof e !== "object") return "command";
    const p = _str(e.prefix);
    // (ASCII punctuation only: a letter / digit starts an app search; lib/launcher.js parsePrefix reads one
    // UTF-16 unit, so an emoji would never match)
    if (!/^[!-\/:-@\[-`{-~]$/.test(p)) return "prefix";
    if (p === "/" || (Array.isArray(builtins) && builtins.indexOf(p) >= 0)) return "builtin";
    if (!_str(e.command).trim()) return "command";
    const list = Array.isArray(all) ? all : [];
    const first = list.findIndex(x => x && typeof x === "object" && _str(x.prefix) === p && _str(x.command).trim());
    if (first >= 0 && list[first] !== e) return "duplicate";
    return "";
}

// the usable entries (in order, at most MAX), with their mode and defaults
function normalise(list, builtins) {
    const all = Array.isArray(list) ? list : [];
    const out = [];
    for (const e of all) {
        if (out.length >= MAX) break;
        if (problem(e, all, builtins)) continue;
        out.push({ prefix: e.prefix, mode: "script:" + e.prefix, label: _str(e.label).trim() || _short(e.command),
                   icon: _icon(e.icon) || ICON, command: e.command, run: _str(e.run).trim() ? e.run : "" });
    }
    return out;
}

function argv(command, term) { return ["sh", "-c", String(command), "sh", String(term ?? "")]; }
function runArgv(e, value) {
    const run = _str(e && e.run);
    return run.trim() ? argv(run, value) : ["wl-copy", "--", String(value ?? "")];
}

// output lines → [{ title, subtitle, value, icon }] (at most limit; a line with no title skipped)
function parse(text, limit) {
    const out = [];
    for (const line of String(text || "").split("\n")) {
        if (out.length >= limit) break;
        const f = line.replace(/\r$/, "").split("\t");
        const title = f[0].trim();
        if (!title) continue;
        out.push({ title: title.slice(0, MAX_TEXT), subtitle: (f[1] ?? "").trim().slice(0, MAX_TEXT),
                   value: f[2] !== undefined && f[2] !== "" ? f[2] : title, icon: _icon(f[3]) });
    }
    return out;
}

if (typeof module !== "undefined") module.exports = { MAX, MAX_TEXT, ICON, problem, normalise, argv, runArgv, parse };
