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

// What a preset leaves out (audit 7 R2#M2 — it is made to be shared): the weather city, the avatar
// (applying one keeps the user's own); monitors by port, never "make model serial" (a screen not
// connected now, so with no port: left out); paths in home as "~/…" (back to the home of whoever
// applies it).
const PRIVATE = [["weather", "city"], ["general", "avatar"]];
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
        return key === "screens" ? a.filter(x => typeof x !== "string" || !monitor(x)) : a;
    }
    if (!_plain(v)) return v;
    const o = {};
    for (const k in v) {
        const nk = idPort[k] !== undefined ? idPort[k] : k;
        if (key === "perScreen" && monitor(nk)) continue;
        const nv = _anon(v[k], nk, idPort, home);
        if (nk === "screen" && typeof nv === "string" && monitor(nv)) continue;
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
    for (const [sec, key] of PRIVATE) if (_plain(config[sec])) delete config[sec][key];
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

// → new user config, or null when the preset is not valid. opts.commands: also take its custom bar modules
// (only after the user confirmed newCommands()).
function applyPreset(user, preset, known, opts) {
    if (!_plain(preset) || !_plain(preset.config)) return null;
    const out = JSON.parse(JSON.stringify(user || {})), ok = sections(known);
    const home = String((opts && opts.home) || "").replace(/\/$/, "");
    for (const k in preset.config) if (ok.indexOf(k) >= 0 && Object.prototype.hasOwnProperty.call(preset.config, k)) out[k] = _home(JSON.parse(JSON.stringify(preset.config[k])), home);
    // (what a preset never carries: the user's own kept)
    for (const [sec, key] of PRIVATE) {
        const mine = _plain((user || {})[sec]) ? user[sec][key] : undefined;
        if (mine !== undefined && _plain(out[sec]) && out[sec][key] === undefined) out[sec][key] = JSON.parse(JSON.stringify(mine));
    }
    if (opts && opts.commands && Array.isArray(preset.config[COMMANDS])) out[COMMANDS] = JSON.parse(JSON.stringify(preset.config[COMMANDS]));
    return out;
}

// The commands applying the preset with its custom modules would start that the user doesn't run yet:
// [{ label, command, click }] (a module counts as known only when both its command and click are).
function newCommands(user, preset) {
    const mods = _plain(preset) && _plain(preset.config) && Array.isArray(preset.config[COMMANDS]) ? preset.config[COMMANDS] : [];
    const str = x => typeof x === "string" ? x : "";
    const have = new Set((Array.isArray((user || {})[COMMANDS]) ? user[COMMANDS] : []).filter(_plain).map(m => str(m.command) + "\u0000" + str(m.click)));
    const out = [];
    for (const m of mods) {
        if (!_plain(m) || !str(m.command).trim()) continue;
        if (have.has(str(m.command) + "\u0000" + str(m.click))) continue;
        out.push({ label: str(m.label), command: str(m.command), click: str(m.click) });
    }
    return out;
}

function fileName(name) {
    const base = String(name || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D")
        .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    return (base || "preset") + ".json";
}

if (typeof module !== "undefined") module.exports = { EXCLUDE, EXTRA, sections, makePreset, applyPreset, newCommands, fileName };
