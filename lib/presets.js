// Config presets: snapshots of the user config (secrets excluded), applied section by section.

const EXCLUDE = ["ai"];   // holds API keys

function _plain(o) { return o !== null && typeof o === "object" && !Array.isArray(o); }

function makePreset(user, name, created) {
    const config = {};
    for (const k in (user || {})) if (EXCLUDE.indexOf(k) < 0) config[k] = JSON.parse(JSON.stringify(user[k]));
    return { name: String(name || "").trim() || "Preset", created: created || 0, config };
}

// → new user config, or null when the preset is not valid
function applyPreset(user, preset) {
    if (!_plain(preset) || !_plain(preset.config)) return null;
    const out = JSON.parse(JSON.stringify(user || {}));
    for (const k in preset.config) if (EXCLUDE.indexOf(k) < 0) out[k] = JSON.parse(JSON.stringify(preset.config[k]));
    return out;
}

function fileName(name) {
    const base = String(name || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D")
        .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    return (base || "preset") + ".json";
}

if (typeof module !== "undefined") module.exports = { EXCLUDE, makePreset, applyPreset, fileName };
