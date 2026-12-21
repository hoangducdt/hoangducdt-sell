const _kind = v => v === null || v === undefined ? "none" : Array.isArray(v) ? "list" : typeof v === "object" ? "object" : "scalar";
const HINT = " — pass the JSON as one quoted argument, a list with a leading space (qs splits an argument that starts with [): ' [1, 2]' or \" $(jq -c . file)\" (fish: \" \"(jq -c . file | string collect))";

function parseValue(raw, current) {
    let v;
    try { v = JSON.parse(String(raw)); } catch (e) { return { ok: false, error: "invalid JSON value: " + e.message + HINT }; }
    const was = _kind(current), now = _kind(v);
    if (was !== "none" && now !== "none" && was !== now) {
        const want = was === "list" ? "a list" : was === "object" ? "an object" : "a single value";
        return { ok: false, error: "not written: this setting expects " + want + ", got " + (now === "list" ? "a list" : now === "object" ? "an object" : "a single value") };
    }
    return { ok: true, value: v };
}

const OPEN = ["desktop.widgets", "niri", "time.hour12", "bar.perScreen", "dock.perScreen"];
const LEGACY_DESKTOP = /^desktop\.(clock(\.|$)|weather\.enabled$|visualiser\.enabled$)/;
function checkKey(path, value, defaults, current) {
    const p = String(path || "");
    if (!p || p.split(".").some(x => !x)) return "not a setting path: " + p;
    if (LEGACY_DESKTOP.test(p) && typeof current === "function" && current("desktop.widgets") !== null && current("desktop.widgets") !== undefined)
        return "obsolete: " + p + " only shaped the first desktop layout — edit desktop.widgets (the desktop widget editor)";
    if (OPEN.some(o => p === o || p.startsWith(o + "."))) return "";
    let cur = defaults;
    for (const k of p.split(".")) {
        if (cur === null || Array.isArray(cur)) return "";
        if (typeof cur !== "object") return "unknown setting: " + p + " (the settings are in lib/defaults.js)";
        if (!Object.prototype.hasOwnProperty.call(cur, k)) return Object.keys(cur).length ? "unknown setting: " + p + " (the settings are in lib/defaults.js)" : "";
        cur = cur[k];
    }
    if (value !== null && cur !== null && typeof cur !== "object" && typeof value !== "object" && typeof value !== typeof cur)
        return "not written: " + p + " expects " + (typeof cur === "number" ? "a number" : typeof cur === "boolean" ? "true / false" : "a string") + ", got " + JSON.stringify(value);
    return "";
}

if (typeof module !== "undefined") module.exports = { parseValue, checkKey };
