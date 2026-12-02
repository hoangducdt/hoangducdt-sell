// `qs ipc call config set <path> <json>`: the value is checked before it is written. qs checks
// the argument count itself ("Too many arguments…" when the caller split the JSON into words:
// unquoted in bash, `(jq …)` in fish splits on lines); what reaches us is one string.

const _kind = v => v === null || v === undefined ? "none" : Array.isArray(v) ? "list" : typeof v === "object" ? "object" : "scalar";
const HINT = " — pass the JSON as one quoted argument, e.g. '[1, 2]' or \"$(jq -c . file)\" (fish: (jq -c . file | string collect))";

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

if (typeof module !== "undefined") module.exports = { parseValue };
