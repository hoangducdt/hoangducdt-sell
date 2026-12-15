// 6.42: drawer groups on the bar. A "drawer-N" module (placed in bar.modules like any other) holds
// other modules behind a button: click it — or hover, when set — to open; open at start by default.
// Config barDrawers: [{ id: "drawer-N", icon: Material name, modules: [ids], open, hover }].

const MAX = 8, MAX_MODS = 16;
const ID_RE = /^drawer-\d{1,3}$/;
const MOD_RE = /^[a-z][a-z0-9-]{0,40}$/;
const ICON_RE = /^[a-z0-9_]{1,64}$/;

function normalize(list) {
    const out = [], seen = {};
    for (const d of Array.isArray(list) ? list : []) {
        if (!d || typeof d !== "object" || !ID_RE.test(String(d.id)) || seen[d.id]) continue;
        seen[d.id] = true;
        const mods = [];
        for (const m of Array.isArray(d.modules) ? d.modules : [])
            if (typeof m === "string" && MOD_RE.test(m) && !ID_RE.test(m) && mods.indexOf(m) < 0 && mods.length < MAX_MODS) mods.push(m);
        out.push({ id: d.id, icon: ICON_RE.test(String(d.icon)) ? d.icon : "more_horiz", modules: mods, open: d.open !== false, hover: d.hover === true });
        if (out.length >= MAX) break;
    }
    return out;
}
function newId(list) {
    const ids = (list || []).map(d => d && d.id);
    for (let n = 1; ; n++) if (ids.indexOf("drawer-" + n) < 0) return "drawer-" + n;
}
function _groups(g) {
    const o = {};
    for (const s of ["left", "center", "right"]) o[s] = Array.isArray(g && g[s]) ? g[s].slice() : [];
    return o;
}
function addModule(list, groups, id, mod) {
    const drawers = normalize(list), g = _groups(groups);
    if (ID_RE.test(String(mod)) || !MOD_RE.test(String(mod))) return { drawers, groups: g };
    for (const s in g) g[s] = g[s].filter(x => x !== mod);
    for (const d of drawers) {
        d.modules = d.modules.filter(x => x !== mod);
        if (d.id === id && d.modules.length < MAX_MODS) d.modules.push(mod);
    }
    return { drawers, groups: g };
}
function removeModule(list, id, mod) {
    return normalize(list).map(d => d.id === id ? Object.assign(d, { modules: d.modules.filter(x => x !== mod) }) : d);
}
function remove(list, groups, id) {
    const all = normalize(list), d = all.find(x => x.id === id), g = _groups(groups);
    for (const s in g) {
        const i = g[s].indexOf(id);
        if (i >= 0) g[s].splice(i, 1, ...(d ? d.modules.filter(m => !Object.keys(g).some(k => g[k].indexOf(m) >= 0)) : []));
    }
    return { drawers: all.filter(x => x.id !== id), groups: g };
}
function used(list) {
    const out = [];
    for (const d of normalize(list)) for (const m of d.modules) out.push(m);
    return out;
}

if (typeof module !== "undefined") module.exports = { MAX, ID_RE, normalize, newId, addModule, removeModule, remove, used };
