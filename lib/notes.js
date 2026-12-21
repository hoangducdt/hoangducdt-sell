const ID = /^t[a-z0-9]{1,24}$/;
const MAX_TITLE = 40;
const MAX_TABS = 30;

function _title(t) { return String(t == null ? "" : t).replace(/\s+/g, " ").trim().slice(0, MAX_TITLE); }
function _has(tabs, id) { return id === "main" || tabs.some(t => t.id === id); }

function clean(text) {
    let o = null;
    try { o = JSON.parse(text); } catch (e) { o = null; }
    const tabs = [];
    for (const t of (o && Array.isArray(o.tabs) ? o.tabs : [])) {
        if (!t || !ID.test(String(t.id)) || tabs.some(x => x.id === t.id) || tabs.length >= MAX_TABS) continue;
        tabs.push({ id: t.id, title: _title(t.title) });
    }
    const cur = o && typeof o.current === "string" && _has(tabs, o.current) ? o.current : "main";
    return { tabs, current: cur };
}

function defaultTitle(tabs, base) {
    const taken = (tabs || []).map(t => t.title);
    for (let n = 2; ; n++) if (taken.indexOf(base + " " + n) < 0) return base + " " + n;
}

function add(state, title, now, base) {
    const tabs = (state && state.tabs) || [];
    let n = Math.floor(Number(now) || 0), id = "";
    do { id = "t" + (n++).toString(36); } while (_has(tabs, id));
    const t = _title(title) || defaultTitle(tabs, base);
    return { id, state: { tabs: tabs.concat([{ id, title: t }]), current: id } };
}

function rename(state, id, title) {
    const t = _title(title);
    if (!t || id === "main" || !state.tabs.some(x => x.id === id)) return state;
    return { tabs: state.tabs.map(x => x.id === id ? { id: x.id, title: t } : x), current: state.current };
}

function remove(state, id) {
    const i = state.tabs.findIndex(x => x.id === id);
    if (id === "main" || i < 0) return state;
    const tabs = state.tabs.filter(x => x.id !== id);
    let cur = state.current;
    if (cur === id) cur = tabs.length ? tabs[Math.min(i, tabs.length - 1)].id : "main";
    return { tabs, current: cur };
}

function fileOf(dir, id) {
    if (id === "main") return dir + "/notes.md";
    return ID.test(String(id)) ? dir + "/notes-" + id + ".md" : "";
}

if (typeof module !== "undefined") module.exports = { clean, defaultTitle, add, rename, remove, fileOf, MAX_TABS };
