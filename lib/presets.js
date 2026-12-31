const EXCLUDE = ["ai", "customModules"];
const COMMANDS = "customModules";
const EXTRA = ["niri", "time"];

function sections(known) {
    return Array.isArray(known) ? known.concat(EXTRA).filter(k => typeof k === "string" && EXCLUDE.indexOf(k) < 0) : [];
}

function _plain(o) { return o !== null && typeof o === "object" && !Array.isArray(o); }

const PRIVATE = [["gameHud", "powerAsked"], ["notifications", "dndBy"], ["notifications", "dndSince"], ["weather", "city"], ["general", "avatar"], ["general", "terminal"], ["display", "profiles"],
    ["notifications", "rules"], ["idle", "lockMinutes"], ["idle", "lockBeforeSleep"], ["idle", "lockFingerprint"],
    ["idle", "battery", "lockMinutes"], ["idle", "enabled"], ["launcher", "terminal"],
    ["hooks"], ["bar", "actions"], ["snippets"], ["launcher", "scriptProviders"], ["launcher", "engines"],
    ["idle", "lockGrace"], ["clipboard", "encrypt"], ["clipboard", "sellStore"], ["localsend"], ["remoteDesktop"], ["lockScreen"], ["shortcuts", "keys"],
    ["calendar", "remote"], ["weather", "coords"], ["weather", "cities"], ["wol"], ["network"], ["location"],
    ["netdrives"], ["crash", "ignore"], ["audio", "ignoredSinks"], ["disks", "watch"], ["rgb", "devices"], ["alarms"], ["docker"]];
const OWN_ENGINE = v => typeof v === "string" && v.startsWith("custom:");
function _get(o, p) { for (const k of p) { if (!_plain(o) || !Object.prototype.hasOwnProperty.call(o, k)) return undefined; o = o[k]; } return o; }
function _drop(o, p) { const up = _get(o, p.slice(0, -1)); if (_plain(up)) delete up[p[p.length - 1]]; }
function _put(o, p, v) {
    for (const k of p.slice(0, -1)) { if (!_plain(o[k])) o[k] = {}; o = o[k]; }
    o[p[p.length - 1]] = JSON.parse(JSON.stringify(v));
}
function _pinsOnly(v, key) {
    if (Array.isArray(v)) return key === "pinned" ? v.filter(x => typeof x === "string" && /^[A-Za-z0-9][^/~]*$/.test(x)) : v.map(x => _pinsOnly(x, ""));
    if (!_plain(v)) return v;
    const o = {};
    for (const k in v) o[k] = _pinsOnly(v[k], k);
    return o;
}
const SCREEN_MAPS = /perScreen$/i, SCREEN_LISTS = /screens$/i, SCREEN_ONE = ["screen", "output"];
function screenKeyed(path) {
    if (path === "desktop.widgets" || path === "mirror.target") return true;
    const k = String(path).split(".").pop();
    return SCREEN_MAPS.test(k) || SCREEN_LISTS.test(k) || SCREEN_ONE.indexOf(k) >= 0;
}
const OWN_OPTIONS = ["url", "disk", "iface"], OWN_PINS = ["url", "folder", "file", "path"];
function _ownPlace(s) { return /^(file:\/\/)?\/(?!usr\/)./.test(s) || /^[a-z][a-z0-9+.-]*:\/\/[^/]*@/i.test(s) || /^[a-z][a-z0-9+.-]*:\/\/[^?#]*[?#]./i.test(s); }
function _ownLine(line) {
    const l = String(line), t = l.slice(l.indexOf("|") + 1).trim();
    return /^([a-z][a-z0-9+.-]*:\/\/|mailto:)/i.test(t) || _ownPlace(t);
}
function _shareWidget(w) {
    if (!_plain(w) || !_plain(w.options)) return w;
    const o = Object.assign({}, w.options);
    for (const k of OWN_OPTIONS) if (o[k] !== undefined && o[k] !== "auto" && o[k] !== "/") delete o[k];
    if (typeof o.place === "string") delete o.place;
    if (typeof o.items === "string") o.items = o.items.split("\n").filter(l => !_ownLine(l)).join("\n");
    return Object.assign({}, w, { options: o });
}
function _share(config) {
    const ws = _get(config, ["desktop", "widgets"]), pins = _get(config, ["dashboard", "pins"]), iface = _get(config, ["dashboard", "perf", "iface"]);
    if (Array.isArray(ws)) config.desktop.widgets = ws.map(_shareWidget);
    if (Array.isArray(pins)) config.dashboard.pins = pins.filter(p => !(_plain(p) && OWN_PINS.indexOf(p.kind) >= 0));
    if (iface !== undefined && iface !== "auto") delete config.dashboard.perf.iface;
}
function _anon(v, key, idPort, home) {
    const str = s => {
        if (idPort[s] !== undefined) return idPort[s];
        if (s.startsWith("!") && idPort[s.slice(1)] !== undefined) return "!" + idPort[s.slice(1)];
        if (home && (s === home || s.startsWith(home + "/"))) return "~" + s.slice(home.length);
        return s;
    };
    const monitor = s => / /.test(String(s).replace(/^!/, ""));
    if (typeof v === "string") return str(v);
    if (Array.isArray(v)) {
        const a = v.map(x => _anon(x, "", idPort, home)).filter(x => typeof x !== "string" || !_ownPlace(x));
        return SCREEN_LISTS.test(key) ? a.filter(x => typeof x !== "string" || !monitor(x)) : a;
    }
    if (!_plain(v)) return v;
    const o = {};
    for (const k in v) {
        const nk = idPort[k] !== undefined ? idPort[k] : k;
        if (SCREEN_MAPS.test(key) && monitor(nk)) continue;
        const nv = _anon(v[k], nk, idPort, home);
        if (typeof nv === "string" && _ownPlace(nv)) continue;
        if (SCREEN_ONE.indexOf(nk) >= 0 && typeof nv === "string" && monitor(nv)) continue;
        o[nk] = nv;
    }
    return o;
}
function makePreset(user, name, created, known, opts) {
    const config = {}, ok = sections(known), o = opts || {};
    const idPort = {};
    for (const port in (o.ids || {})) idPort[o.ids[port]] = port;
    const home = String(o.home || "").replace(/\/$/, "");
    for (const k in (user || {})) if (ok.indexOf(k) >= 0) config[k] = _anon(JSON.parse(JSON.stringify(user[k])), k, idPort, home);
    for (const p of PRIVATE) _drop(config, p);
    _share(config);
    if (/ /.test(_get(config, ["mirror", "target"]) || "")) delete config.mirror.target;
    if (OWN_ENGINE(_get(config, ["launcher", "webEngine"]))) delete config.launcher.webEngine;
    for (const k in config) config[k] = _pinsOnly(config[k], k);
    if (o.commands && Array.isArray((user || {})[COMMANDS])) config[COMMANDS] = JSON.parse(JSON.stringify(user[COMMANDS]));
    return { name: String(name || "").trim() || "Preset", created: created || 0, config };
}
function _home(v, home) {
    if (typeof v === "string") return home && (v === "~" || v.startsWith("~/")) ? home + v.slice(1) : v;
    if (Array.isArray(v)) return v.map(x => _home(x, home));
    if (!_plain(v)) return v;
    const o = {};
    for (const k in v) o[k] = _home(v[k], home);
    return o;
}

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

function applyPreset(user, preset, known, opts) {
    if (!_plain(preset) || !_plain(preset.config)) return null;
    const out = JSON.parse(JSON.stringify(user || {})), ok = sections(known);
    const home = String((opts && opts.home) || "").replace(/\/$/, "");
    for (const k in preset.config) if (ok.indexOf(k) >= 0 && Object.prototype.hasOwnProperty.call(preset.config, k)) out[k] = _pinsOnly(_home(JSON.parse(JSON.stringify(preset.config[k])), home), k);
    for (const p of PRIVATE) {
        const mine = _get(user || {}, p);
        if (mine !== undefined) _put(out, p, mine); else _drop(out, p);
    }
    if (OWN_ENGINE(_get(out, ["launcher", "webEngine"]))) {
        const mine = _get(user || {}, ["launcher", "webEngine"]);
        if (mine === undefined) delete out.launcher.webEngine; else out.launcher.webEngine = mine;
    }
    if (opts && opts.commands && Array.isArray(preset.config[COMMANDS])) out[COMMANDS] = JSON.parse(JSON.stringify(preset.config[COMMANDS]));
    if (!(opts && opts.commands)) _dropClickCmds(out, new Set(_clickCmds(user || {}).map(c => c.command)));
    return out;
}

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
