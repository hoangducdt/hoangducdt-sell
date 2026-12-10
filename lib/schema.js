// JSON-schema → flat field list for generated settings editors (Claude Code settings.json).
// kind: boolean | number | string | enum | list (array of scalars) | object | json (anything else)

function _resolve(schema, s) {
    if (s && s.$ref && /^#\/(\$defs|definitions)\//.test(s.$ref)) {
        const [, bag, name] = s.$ref.split("/");
        return Object.assign({}, (schema[bag] || {})[name] || {}, s, { $ref: undefined });
    }
    return s || {};
}

function _short(d) {
    const t = String(d || "").split("\n")[0].trim();
    const m = /^(.*?[.!?])(\s|$)/.exec(t);
    return (m ? m[1] : t).slice(0, 160);
}

function field(schema, key, raw) {
    const s = _resolve(schema, raw);
    const f = { key, desc: _short(s.description), kind: "json", enum: null, free: false, children: [], def: s.default };
    let type = Array.isArray(s.type) ? s.type.find(t => t !== "null") : s.type;
    if (!type && Array.isArray(s.anyOf || s.oneOf)) {
        const alts = (s.anyOf || s.oneOf).map(a => _resolve(schema, a));
        const en = alts.find(a => Array.isArray(a.enum));
        if (en) { f.kind = "enum"; f.enum = en.enum.slice(); f.free = alts.length > 1; if (!f.desc) f.desc = _short(en.description); return f; }
        type = alts.map(a => a.type).find(t => t && t !== "null");
    }
    if (Array.isArray(s.enum)) { f.kind = "enum"; f.enum = s.enum.slice(); return f; }
    if (type === "boolean") f.kind = "boolean";
    else if (type === "integer" || type === "number") f.kind = "number";
    else if (type === "string") f.kind = "string";
    else if (type === "array") {
        const it = _resolve(schema, s.items);
        f.kind = ["string", "number", "integer"].indexOf(it.type) >= 0 || (!it.type && !it.properties) ? "list" : "json";
    } else if (type === "object") {
        f.kind = "object";
        f.children = Object.keys(s.properties || {}).map(k => field(schema, k, s.properties[k]));
    }
    return f;
}

function fields(schema) {
    const p = (schema && schema.properties) || {};
    return Object.keys(p).filter(k => k !== "$schema").map(k => field(schema, k, p[k]));
}

function search(list, q) {
    const s = String(q || "").trim().toLowerCase();
    if (!s) return list;
    return list.filter(f => f.key.toLowerCase().includes(s) || f.desc.toLowerCase().includes(s) || (f.enum || []).some(e => String(e).toLowerCase().includes(s)));
}

// A downloaded file is only trusted when it looks like the real (large) settings schema.
function isSchema(d) {
    return !!d && typeof d === "object" && !!d.properties && typeof d.properties === "object" && Object.keys(d.properties).length >= 20;
}

if (typeof module !== "undefined") module.exports = { fields, field, search, isSchema };
