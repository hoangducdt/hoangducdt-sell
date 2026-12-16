// 6.60: the apps on a workspace, for the "apps" workspace face: each app once, in the order of the
// columns (floating windows last), at most `max` — `extra` is how many more there are. A window
// with no app id counts as "?".

function apps(windows, max) {
    const list = (Array.isArray(windows) ? windows : []).slice();
    const pos = x => { const p = x && x.layout && x.layout.pos_in_scrolling_layout; return Array.isArray(p) ? p[0] * 1000 + (p[1] || 0) : 1e9; };
    list.sort((a, b) => pos(a) - pos(b) || (a.id || 0) - (b.id || 0));
    const ids = [];
    for (const x of list) {
        const id = x && typeof x.app_id === "string" && x.app_id ? x.app_id : "?";
        if (ids.indexOf(id) < 0) ids.push(id);
    }
    const n = Math.max(0, max | 0);
    return { ids: ids.slice(0, n), extra: Math.max(0, ids.length - n) };
}

// 6.92 (bar.workspaces.windowCount): the badge on a workspace cell — its window count, "9+" past nine,
// "" for none or when off; never on the apps / columns faces (they show the windows themselves)
function countBadge(n, face, on) {
    if (!on || face === "apps" || face === "columns" || !(n > 0)) return "";
    return n > 9 ? "9+" : String(Math.round(n));
}

if (typeof module !== "undefined") module.exports = { apps, countBadge };
