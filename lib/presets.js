// Config presets: snapshots of the user config (secrets excluded), applied section by section.
// A preset file can come from someone else (import): only the shell's own sections are read from it
// or written into it — `known` is the list of config sections (Object.keys(DEFAULTS), passed in by the
// caller), minus EXCLUDE. An unknown key is never copied (4.22 B3); without the list nothing is.

const EXCLUDE = ["ai", "customModules"];   // API keys; commands the bar runs (a preset from someone else must not add one)
// customModules travel only on request (opts.commands): saved with "kèm lệnh", applied only after the user
// confirmed the commands newCommands() lists (5.85). The "ai" section never travels.
const COMMANDS = "customModules";
// sections the user config has with no entry in DEFAULTS (a test keeps this list complete)
const EXTRA = ["niri", "time"];

function sections(known) {
    return Array.isArray(known) ? known.concat(EXTRA).filter(k => typeof k === "string" && EXCLUDE.indexOf(k) < 0) : [];
}

function _plain(o) { return o !== null && typeof o === "object" && !Array.isArray(o); }

// What a preset leaves out (audit 7 R2#M2 — it is made to be shared): the weather city, the avatar,
// the monitor profiles (keyed "<make model serial> + …"), the text notification rules match (names of
// people, chats — audit 8 R2#H4); and what it never sets, from anyone (audit 8 R2#M1): the terminal
// ("Open terminal" runs it), the screen lock settings. Applying one keeps the user's own of each.
// Monitors by port, never "make model serial" (a screen not connected now, so with no port: left out);
// paths in home as "~/…" (back to the home of whoever applies it).
const PRIVATE = [["weather", "city"], ["general", "avatar"], ["general", "terminal"], ["display", "profiles"],
    ["notifications", "rules"], ["idle", "lockMinutes"], ["idle", "lockBeforeSleep"], ["idle", "lockFingerprint"],
    ["idle", "battery", "lockMinutes"], ["idle", "enabled"], ["launcher", "terminal"],
    ["hooks"], ["bar", "actions"], ["snippets"], ["launcher", "scriptProviders"],
    ["idle", "lockGrace"], ["clipboard", "encrypt"], ["localsend"], ["remoteDesktop"], ["lockScreen"], ["shortcuts", "keys"],
    ["calendar", "remote"], ["weather", "coords"], ["weather", "cities"], ["wol"], ["network"], ["location"],
    ["netdrives"]];
// (audit 11 R2#1: the secret iCal URLs, where the user lives — weather coordinates
// and cities, location by IP —, the Wake-on-LAN machines (MAC), the VPN proxy and the DNS servers, the
// network drives (user@host). Every leaf key of DEFAULTS is classified: tests/fixtures/preset-shared.txt
// lists those fine to share)
// (6.56 event hooks, 6.57 bar mouse actions: commands the shell runs on its own — at start, on a click;
// 6.65 snippets: the user's own texts — addresses, signatures; 6.66.1 launcher script providers: commands)
// (audit 9: idle.enabled off stopped the auto-lock too; launcher.terminal is the old key of the terminal,
// still read when general.terminal is not set — R2-M2, R4-2)
// (audit 10 R2#3: the lock grace — open without a password after an idle lock —, clipboard encryption,
// LocalSend receiving — into any folder, ~/.config/autostart too —, remote desktop, the lock screen's
// screenshot, the shell's shortcut keys — written into niri's config)
function _get(o, p) { for (const k of p) { if (!_plain(o) || !Object.prototype.hasOwnProperty.call(o, k)) return undefined; o = o[k]; } return o; }
function _drop(o, p) { const up = _get(o, p.slice(0, -1)); if (_plain(up)) delete up[p[p.length - 1]]; }
function _put(o, p, v) {
    // (a missing level is made: a preset's idle with no battery lost the user's battery lock — audit 9 R1-M2)
    for (const k of p.slice(0, -1)) { if (!_plain(o[k])) o[k] = {}; o = o[k]; }
    o[p[p.length - 1]] = JSON.parse(JSON.stringify(v));
}
// a pinned entry (dock, launcher) is an app id or a desktop entry's name (spaces allowed: games' entries);
// one naming a path ran that file (audit 8 R2#M1/#M4); one that is not text broke the dock (audit 9 R1-L3)
function _pinsOnly(v, key) {
    if (Array.isArray(v)) return key === "pinned" ? v.filter(x => typeof x === "string" && /^[A-Za-z0-9][^/~]*$/.test(x)) : v.map(x => _pinsOnly(x, ""));
    if (!_plain(v)) return v;
    const o = {};
    for (const k in v) o[k] = _pinsOnly(v[k], k);
    return o;
}
// Where the shell saves a monitor key (lib/screencfg.js screenKey), by the last part of the key's path
// (audit 9 R2-H2: only perScreen / screens / screen were cleaned — desktop.widgetScreens,
// wallpaper.fitPerScreen, wallpaper.video.resolutionPerScreen, gameHud.output carried the serial of a
// screen unplugged since; a test checks every Config.set with screenKey / keysOf is one of these)
const SCREEN_MAPS = /perScreen$/i, SCREEN_LISTS = /screens$/i, SCREEN_ONE = ["screen", "output"];
// (desktop.widgets: each widget's "screen")
function screenKeyed(path) {
    if (path === "desktop.widgets") return true;
    const k = String(path).split(".").pop();
    return SCREEN_MAPS.test(k) || SCREEN_LISTS.test(k) || SCREEN_ONE.indexOf(k) >= 0;
}
function _anon(v, key, idPort, home) {
    const str = s => {
        if (idPort[s] !== undefined) return idPort[s];
        if (s.startsWith("!") && idPort[s.slice(1)] !== undefined) return "!" + idPort[s.slice(1)];
        if (home && (s === home || s.startsWith(home + "/"))) return "~" + s.slice(home.length);
        return s;
    };
    // (a monitor key: "make model serial" has spaces, a port never does)
    const monitor = s => / /.test(String(s).replace(/^!/, ""));
    if (typeof v === "string") return str(v);
    if (Array.isArray(v)) {
        const a = v.map(x => _anon(x, "", idPort, home));
        return SCREEN_LISTS.test(key) ? a.filter(x => typeof x !== "string" || !monitor(x)) : a;
    }
    if (!_plain(v)) return v;
    const o = {};
    for (const k in v) {
        const nk = idPort[k] !== undefined ? idPort[k] : k;
        if (SCREEN_MAPS.test(key) && monitor(nk)) continue;
        const nv = _anon(v[k], nk, idPort, home);
        if (SCREEN_ONE.indexOf(nk) >= 0 && typeof nv === "string" && monitor(nv)) continue;
        o[nk] = nv;
    }
    return o;
}
// opts: { commands, ids: { port → monitor key } (Config.screenIds), home }
function makePreset(user, name, created, known, opts) {
    const config = {}, ok = sections(known), o = opts || {};
    const idPort = {};
    for (const port in (o.ids || {})) idPort[o.ids[port]] = port;
    const home = String(o.home || "").replace(/\/$/, "");
    for (const k in (user || {})) if (ok.indexOf(k) >= 0) config[k] = _anon(JSON.parse(JSON.stringify(user[k])), k, idPort, home);
    for (const p of PRIVATE) _drop(config, p);
    for (const k in config) config[k] = _pinsOnly(config[k], k);
    if (o.commands && Array.isArray((user || {})[COMMANDS])) config[COMMANDS] = JSON.parse(JSON.stringify(user[COMMANDS]));
    return { name: String(name || "").trim() || "Preset", created: created || 0, config };
}
// "~/…" in a preset → the home of whoever applies it (opts.home)
function _home(v, home) {
    if (typeof v === "string") return home && (v === "~" || v.startsWith("~/")) ? home + v.slice(1) : v;
    if (Array.isArray(v)) return v.map(x => _home(x, home));
    if (!_plain(v)) return v;
    const o = {};
    for (const k in v) o[k] = _home(v[k], home);
    return o;
}

// Commands a click runs, outside the custom bar modules (audit 10 R2#3: a preset carried them with nothing
// asked): a dashboard pin of kind "cmd", a button widget's command, a shortcuts widget's "$ …" / "> …"
// lines (read as lib/shortcuts.js reads them) → [{ label, command }]
function _scCmd(line) {
    const l = String(line).trim();
    if (!l || l.charAt(0) === "#") return "";
    const bar = l.indexOf("|"), t = (bar >= 0 ? l.slice(bar + 1) : l).trim();
    return /^(\$|>)/.test(t) ? t.replace(/^(\$|>)\s*/, "") : "";
}
const _cmdStr = x => typeof x === "string" ? x.trim() : "";
function _clickCmds(cfg) {
    const out = [], pins = _get(cfg, ["dashboard", "pins"]), ws = _get(cfg, ["desktop", "widgets"]);
    if (Array.isArray(pins)) for (const p of pins) if (_plain(p) && p.kind === "cmd" && _cmdStr(p.target)) out.push({ label: _cmdStr(p.label), command: _cmdStr(p.target) });
    if (Array.isArray(ws)) for (const w of ws) {
        if (!_plain(w) || !_plain(w.options)) continue;
        if (w.type === "button" && _cmdStr(w.options.command)) out.push({ label: _cmdStr(w.options.label), command: _cmdStr(w.options.command) });
        if (w.type === "shortcuts" && typeof w.options.items === "string")
            for (const l of w.options.items.split("\n")) { const c = _scCmd(l); if (c) out.push({ label: l.indexOf("|") >= 0 ? l.slice(0, l.indexOf("|")).trim() : "", command: c }); }
    }
    return out;
}
// the click commands of cfg the user does not have (`have`) taken out: a pin dropped, a button's command
// emptied, a shortcuts line dropped
function _dropClickCmds(cfg, have) {
    const pins = _get(cfg, ["dashboard", "pins"]), ws = _get(cfg, ["desktop", "widgets"]);
    if (Array.isArray(pins)) cfg.dashboard.pins = pins.filter(p => !(_plain(p) && p.kind === "cmd") || have.has(_cmdStr(p.target)));
    if (Array.isArray(ws)) for (const w of ws) {
        if (!_plain(w) || !_plain(w.options)) continue;
        if (w.type === "button" && _cmdStr(w.options.command) && !have.has(_cmdStr(w.options.command))) w.options.command = "";
        if (w.type === "shortcuts" && typeof w.options.items === "string")
            w.options.items = w.options.items.split("\n").filter(l => { const c = _scCmd(l); return !c || have.has(c); }).join("\n");
    }
}

// → new user config, or null when the preset is not valid. opts.commands: also take its custom bar modules
// (only after the user confirmed newCommands()).
function applyPreset(user, preset, known, opts) {
    if (!_plain(preset) || !_plain(preset.config)) return null;
    const out = JSON.parse(JSON.stringify(user || {})), ok = sections(known);
    const home = String((opts && opts.home) || "").replace(/\/$/, "");
    for (const k in preset.config) if (ok.indexOf(k) >= 0 && Object.prototype.hasOwnProperty.call(preset.config, k)) out[k] = _pinsOnly(_home(JSON.parse(JSON.stringify(preset.config[k])), home), k);
    // (what a preset never carries or sets — one from someone else may have it: the user's own kept)
    for (const p of PRIVATE) {
        const mine = _get(user || {}, p);
        if (mine !== undefined) _put(out, p, mine); else _drop(out, p);
    }
    if (opts && opts.commands && Array.isArray(preset.config[COMMANDS])) out[COMMANDS] = JSON.parse(JSON.stringify(preset.config[COMMANDS]));
    // a click command the user has not seen: only after their yes (newCommands lists them)
    if (!(opts && opts.commands)) _dropClickCmds(out, new Set(_clickCmds(user || {}).map(c => c.command)));
    return out;
}

// The commands applying the preset with its custom modules would start that the user doesn't run yet:
// [{ label, command, click, onUpdate, runIf }] (a module counts as known only when its command, click, onUpdate and runIf all are).
function newCommands(user, preset, preview) {
    const mods = _plain(preset) && _plain(preset.config) && Array.isArray(preset.config[COMMANDS]) ? preset.config[COMMANDS] : [];
    const str = x => typeof x === "string" ? x : "";
    const have = new Set((Array.isArray((user || {})[COMMANDS]) ? user[COMMANDS] : []).filter(_plain).map(m => str(m.command) + "\u0000" + str(m.click) + "\u0000" + str(m.onUpdate) + "\u0000" + str(m.runIf)));
    const out = [];
    for (const m of mods) {
        if (!_plain(m) || !str(m.command).trim()) continue;
        if (have.has(str(m.command) + "\u0000" + str(m.click) + "\u0000" + str(m.onUpdate) + "\u0000" + str(m.runIf))) continue;
        out.push({ label: shown(str(m.label), preview), command: str(m.command), click: str(m.click),
                   shown: shown(str(m.command), preview), clickShown: shown(str(m.click), preview),
                   onUpdate: str(m.onUpdate), updateShown: shown(str(m.onUpdate), preview),
                   runIf: str(m.runIf), runIfShown: shown(str(m.runIf), preview) });
    }
    const mine = new Set(_clickCmds(user || {}).map(c => c.command)), seen = new Set();
    for (const c of _plain(preset) && _plain(preset.config) ? _clickCmds(preset.config) : []) {
        if (mine.has(c.command) || seen.has(c.command)) continue;
        seen.add(c.command);
        out.push({ label: shown(c.label, preview), command: c.command, click: "", shown: shown(c.command, preview), clickShown: "",
                   onUpdate: "", updateShown: "", runIf: "", runIfShown: "" });
    }
    return out;
}
// A command as the user must read it before saying yes (audit 8 R2#H5): characters that reorder or hide
// text as ⟨U+XXXX⟩ (lib/reveal.js reveal: bidi controls, zero-width, control characters, right-to-left
// letters, separators — audit 9 R2-H3), a new line as ⏎ — the raw text could show "curl … | sh" as a
// comment (Trojan Source). preview: Rv.reveal (QML passes it; node requires it).
const _A = (typeof require !== "undefined") ? { commandPreview: require("./reveal.js").reveal } : null;
function shown(s, preview) {
    const f = preview || (_A ? _A.commandPreview : null);
    if (!f) throw new Error("commandPreview not given");
    return f(String(s).replace(/\n/g, "⏎")).text;
}

function fileName(name) {
    const base = String(name || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D")
        .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    return (base || "preset") + ".json";
}

if (typeof module !== "undefined") module.exports = { EXCLUDE, EXTRA, PRIVATE, screenKeyed, sections, makePreset, applyPreset, newCommands, shown, fileName };
