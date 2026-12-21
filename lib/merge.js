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

function readBack(parsed, current, writePending) {
    if (writePending) return null;
    return JSON.stringify(parsed) === JSON.stringify(current) ? null : parsed;
}

function readText(text, loaded) {
    if (!/\S/.test(text || "")) return loaded ? null : {};
    const parsed = JSON.parse(text);
    if (!isPlainObject(parsed)) throw new Error("root is not an object");
    return parsed;
}

if (typeof module !== "undefined") module.exports = { isPlainObject, clone, deepMerge, getPath, setPath, readBack, readText };
