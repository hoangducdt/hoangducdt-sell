// `qs ipc call config set <path> <json>`: the value is checked before it is written. qs checks
// the argument count itself ("Too many arguments…" when the caller split the JSON into words:
// unquoted in bash, `(jq …)` in fish splits on lines — and qs's own CLI parser splits ANY argument
// that starts with "[" into a list, so a list needs a leading space: ' [1, 2]'); what reaches us is
// one string (JSON.parse ignores the space).

const _kind = v => v === null || v === undefined ? "none" : Array.isArray(v) ? "list" : typeof v === "object" ? "object" : "scalar";
const HINT = " — pass the JSON as one quoted argument, a list with a leading space (qs splits an argument that starts with [): ' [1, 2]' or \" $(jq -c . file)\" (fish: \" \"(jq -c . file | string collect))";

// → { ok: true, value } or { ok: false, error }. `current`: the value there now (null/undefined:
// anything goes). A list stays a list and an object an object (null resets either).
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

// A setting the shell reads (audit 3 R4#6): its default is in lib/defaults.js, or it sits under a
// place that holds free-form entries — a list, null, an empty map ({}: per-screen values, user
// themes…), the per-screen overrides, and the few keys whose absence means something
// (tests/config-keys.test.js UNSET_MEANS). → "" when fine, else the reason.
const OPEN = ["desktop.widgets", "niri", "time.hour12", "bar.perScreen", "dock.perScreen"];
// keys that shaped only the first desktop widget layout (lib/widgets.js migrateLegacy): once
// desktop.widgets exists nothing reads them — "ok" and no change misled (audit 10 R4#9)
const LEGACY_DESKTOP = /^desktop\.(clock(\.|$)|weather\.enabled$|visualiser\.enabled$)/;
// current: (path) → the config's value now (to see a key gone obsolete); optional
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
    // a single value of the default's kind (a number stays a number…); null resets it
    if (value !== null && cur !== null && typeof cur !== "object" && typeof value !== "object" && typeof value !== typeof cur)
        return "not written: " + p + " expects " + (typeof cur === "number" ? "a number" : typeof cur === "boolean" ? "true / false" : "a string") + ", got " + JSON.stringify(value);
    return "";
}

if (typeof module !== "undefined") module.exports = { parseValue, checkKey };
