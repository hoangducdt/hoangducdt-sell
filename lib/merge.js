// Pure helpers for config objects. Usable from QML (import "merge.js" as Merge) and node.

function isPlainObject(v) {
    return v !== null && typeof v === "object" && !Array.isArray(v);
}

function _own(o, k) {
    return Object.prototype.hasOwnProperty.call(o, k);
}

function clone(v) {
    if (Array.isArray(v)) return v.map(clone);
    if (isPlainObject(v)) {
        const out = {};
        for (const k of Object.keys(v)) if (k !== "__proto__") out[k] = clone(v[k]);
        return out;
    }
    return v;
}

// Override wins, except: null/undefined override keeps base; a type mismatch
// against an object/array in base keeps base (protects against corrupt config).
function deepMerge(base, over) {
    if (over === null || over === undefined) return clone(base);
    if (isPlainObject(base)) {
        if (!isPlainObject(over)) return clone(base);
        const out = clone(base);
        for (const k of Object.keys(over)) {
            if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
            out[k] = _own(base, k) ? deepMerge(base[k], over[k]) : clone(over[k]);
        }
        return out;
    }
    if (Array.isArray(base) && !Array.isArray(over)) return clone(base);
    if (base !== undefined && base !== null && typeof base !== typeof over) return clone(base);
    return clone(over);
}

function getPath(obj, path, fallback) {
    let cur = obj;
    const parts = path.split(".");
    for (let i = 0; i < parts.length; i++) {
        if (cur === null || typeof cur !== "object" || !_own(cur, parts[i])) return fallback;
        cur = cur[parts[i]];
    }
    return cur === undefined ? fallback : cur;
}

function setPath(obj, path, value) {
    const out = isPlainObject(obj) ? clone(obj) : {};
    const parts = path.split(".");
    if (parts.some(p => p === "__proto__" || p === "constructor" || p === "prototype")) return out;
    // null: the key taken out (its default applies again), and the objects that leaves empty — a "reset"
    // left "<key>": null and empty blocks in config.json (audit 11 R4#8)
    if (value === null) {
        const chain = [out];
        for (let i = 0; i < parts.length - 1; i++) {
            const next = chain[i][parts[i]];
            if (!isPlainObject(next)) return out;
            chain.push(next);
        }
        delete chain[parts.length - 1][parts[parts.length - 1]];
        for (let i = parts.length - 2; i >= 0 && Object.keys(chain[i + 1]).length === 0; i--) delete chain[i][parts[i]];
        return out;
    }
    let cur = out;
    for (let i = 0; i < parts.length - 1; i++) {
        if (!isPlainObject(cur[parts[i]])) cur[parts[i]] = {};
        cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = clone(value);
    return out;
}

// config.json read back (ours or edited outside) → the config to take, or null to keep the one in
// memory: a write of ours still pending holds a newer change (a Config.set after the last write) — the
// older file must not replace it (audit 4 R1#H1); the same content changes nothing (no binding churn)
function readBack(parsed, current, writePending) {
    if (writePending) return null;
    return JSON.stringify(parsed) === JSON.stringify(current) ? null : parsed;
}

// config.json text → the parsed config, or null for an empty file once a config was loaded: a program
// rewriting the file in place truncates it first, and that empty read once replaced the whole config
// (the next write saved the loss). Like a deleted file, it never replaces the config in memory; only
// the first read takes an empty file as an empty config. Throws on broken JSON or a non-object root.
function readText(text, loaded) {
    if (!/\S/.test(text || "")) return loaded ? null : {};
    const parsed = JSON.parse(text);
    if (!isPlainObject(parsed)) throw new Error("root is not an object");
    return parsed;
}

if (typeof module !== "undefined") module.exports = { isPlainObject, clone, deepMerge, getPath, setPath, readBack, readText };
