const MAX_RULES = 50;

function clean(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const x of list) {
        if (typeof x !== "string") continue;
        const r = x.trim();
        if (!r || /[\r\n]/.test(r) || out.indexOf(r) >= 0) continue;
        if (/^title:/i.test(r) && !r.slice(6).trim()) continue;
        out.push(r);
        if (out.length >= MAX_RULES) break;
    }
    return out;
}

function rules(list) {
    const out = { apps: {}, titles: [] };
    for (const r of clean(list)) {
        if (/^title:/i.test(r)) out.titles.push(r.slice(6).trim().toLowerCase());
        else out.apps[r.toLowerCase()] = true;
    }
    return out;
}

function matches(win, r) {
    if (!win || !r) return false;
    if (r.apps[String(win.app_id || "").toLowerCase()] === true) return true;
    const t = String(win.title || "").toLowerCase();
    return !!t && r.titles.some(x => t.indexOf(x) >= 0);
}

function isSticky(win, r, ids) {
    return !!win && ((ids && ids[win.id] === true) || matches(win, r));
}

function describe(rule) {
    const r = String(rule || "");
    return /^title:/i.test(r) ? { byTitle: true, text: r.slice(6).trim() } : { byTitle: false, text: r };
}

function activeByOutput(workspaces) {
    const out = {};
    for (const w of workspaces || []) if (w && w.is_active && w.output) out[w.output] = w.id;
    return out;
}

function changedOutputs(before, now) {
    const out = {};
    if (!before) return out;
    for (const o of Object.keys(now || {})) if (before[o] !== undefined && before[o] !== now[o]) out[o] = now[o];
    return out;
}

function moves(windows, workspaces, changed, r, ids) {
    const byId = {};
    for (const w of workspaces || []) if (w) byId[w.id] = w;
    const out = [];
    for (const win of windows || []) {
        const from = byId[win && win.workspace_id];
        if (!from || changed[from.output] === undefined) continue;
        const to = byId[changed[from.output]];
        if (!to || to.id === from.id || !isSticky(win, r, ids)) continue;
        out.push({ id: win.id, idx: to.idx });
    }
    return out;
}

function toggle(ids, id) {
    if (!(Number.isInteger(id) && id >= 0)) return ids;
    const out = Object.assign({}, ids);
    if (out[id]) delete out[id];
    else out[id] = true;
    return out;
}

function prune(ids, windows) {
    const open = {};
    for (const w of windows || []) if (w) open[w.id] = true;
    const keys = Object.keys(ids || {});
    if (keys.every(k => open[k])) return ids;
    const out = {};
    for (const k of keys) if (open[k]) out[k] = true;
    return out;
}

function argv(m) {
    if (!m || !Number.isInteger(m.id) || !(Number.isInteger(m.idx) && m.idx > 0)) return null;
    return ["niri", "msg", "action", "move-window-to-workspace", "--window-id", String(m.id), "--focus", "false", String(m.idx)];
}

if (typeof module !== "undefined") module.exports = { MAX_RULES, clean, rules, describe, matches, isSticky, activeByOutput, changedOutputs, moves, toggle, prune, argv };
