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

function makePreset(user, name, created, known, opts) {
    const config = {}, ok = sections(known);
    for (const k in (user || {})) if (ok.indexOf(k) >= 0) config[k] = JSON.parse(JSON.stringify(user[k]));
    if (opts && opts.commands && Array.isArray((user || {})[COMMANDS])) config[COMMANDS] = JSON.parse(JSON.stringify(user[COMMANDS]));
    return { name: String(name || "").trim() || "Preset", created: created || 0, config };
}

// → new user config, or null when the preset is not valid. opts.commands: also take its custom bar modules
// (only after the user confirmed newCommands()).
function applyPreset(user, preset, known, opts) {
    if (!_plain(preset) || !_plain(preset.config)) return null;
    const out = JSON.parse(JSON.stringify(user || {})), ok = sections(known);
    for (const k in preset.config) if (ok.indexOf(k) >= 0 && Object.prototype.hasOwnProperty.call(preset.config, k)) out[k] = JSON.parse(JSON.stringify(preset.config[k]));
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
