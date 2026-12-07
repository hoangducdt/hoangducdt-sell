// Config presets: snapshots of the user config (secrets excluded), applied section by section.
// A preset file can come from someone else (import): only the shell's own sections are read from it
// or written into it — `known` is the list of config sections (Object.keys(DEFAULTS), passed in by the
// caller), minus EXCLUDE. An unknown key is never copied (4.22 B3); without the list nothing is.

const EXCLUDE = ["ai", "customModules"];   // API keys; commands the bar runs (a preset from someone else must not add one)
// sections the user config has with no entry in DEFAULTS (a test keeps this list complete)
const EXTRA = ["niri", "time"];

function sections(known) {
    return Array.isArray(known) ? known.concat(EXTRA).filter(k => typeof k === "string" && EXCLUDE.indexOf(k) < 0) : [];
}

function _plain(o) { return o !== null && typeof o === "object" && !Array.isArray(o); }

function makePreset(user, name, created, known) {
    const config = {}, ok = sections(known);
    for (const k in (user || {})) if (ok.indexOf(k) >= 0) config[k] = JSON.parse(JSON.stringify(user[k]));
    return { name: String(name || "").trim() || "Preset", created: created || 0, config };
}

// → new user config, or null when the preset is not valid
function applyPreset(user, preset, known) {
    if (!_plain(preset) || !_plain(preset.config)) return null;
    const out = JSON.parse(JSON.stringify(user || {})), ok = sections(known);
    for (const k in preset.config) if (ok.indexOf(k) >= 0 && Object.prototype.hasOwnProperty.call(preset.config, k)) out[k] = JSON.parse(JSON.stringify(preset.config[k]));
    return out;
}

function fileName(name) {
    const base = String(name || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D")
        .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    return (base || "preset") + ".json";
}

if (typeof module !== "undefined") module.exports = { EXCLUDE, EXTRA, sections, makePreset, applyPreset, fileName };
