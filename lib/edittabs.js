const TINTS = ["", "#e8b84a", "#6fbf73", "#5aa9e6", "#ef8354", "#b388eb"];
const SORTS = ["name", "-name", "path", "-path", "type", "-type", "size", "-size", "time", "-time"];

function toClose(tabs, at, how) {
    const loose = t => !t.pinned;
    switch (how) {
    case "All": return tabs.slice();
    case "Others": return tabs.filter((t, i) => i !== at && loose(t));
    case "Left": return tabs.filter((t, i) => i < at && loose(t));
    case "Right": return tabs.filter((t, i) => i > at && loose(t));
    case "Unchanged": return tabs.filter(t => loose(t) && !t.changed);
    case "Unpinned": return tabs.filter(loose);
    }
    return [];
}
function settled(tabs) { return tabs.filter(t => t.pinned).concat(tabs.filter(t => !t.pinned)); }
function moved(tabs, from, to) {
    const out = tabs.slice();
    if (from < 0 || from >= tabs.length) return out;
    out.splice(Math.max(0, Math.min(tabs.length - 1, to)), 0, out.splice(from, 1)[0]);
    return settled(out);
}
function _type(name) { const i = name.lastIndexOf("."); return i > 0 ? name.slice(i + 1).toLowerCase() : ""; }
function _order(a, b) { return typeof a === "number" ? a - b : String(a).localeCompare(String(b)); }
function sorted(tabs, how, info) {
    const down = how[0] === "-", key = down ? how.slice(1) : how;
    const value = t => { const i = info(t); return key === "type" ? _type(i.name) : i[key]; };
    return settled(tabs.map((t, n) => ({ t, n, v: value(t) })).sort((a, b) => (down ? -1 : 1) * _order(a.v, b.v) || a.n - b.n).map(x => x.t));
}
function remember(list, path, max) { return path ? [path].concat(list.filter(p => p !== path)).slice(0, max || 30) : list; }
function badName(name) { return !name || name === "." || name === ".." || /[/\0\n]/.test(name) || unescape(encodeURIComponent(name)).length > 255; }

function later(queue, key) { return queue.indexOf(key) >= 0 ? queue : queue.concat([key]); }

function closing(d) {
    if (d.changed) return "ask";
    return d.kept && !d.ready ? "wait" : "drop";
}
function dropsOnRefusal(d, why) { return !d.ready && !d.kept && !(why === "draft" && d.file); }

if (typeof module !== "undefined") module.exports = { later, closing, dropsOnRefusal, TINTS, SORTS, toClose, settled, moved, sorted, remember, badName };
