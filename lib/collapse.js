// Collapsible parts of Settings: the rail's groups (Cá nhân hoá / Hệ thống / Nâng cao) and the
// section headings inside pages. The collapsed ones are kept in config (settings.collapsed*).

// starts: { pageIndex: groupId } where each group begins → the group of page `i` ("" before the first)
function groupOf(starts, i) {
    let g = "", best = -1;
    for (const k in starts) {
        const n = +k;
        if (n <= i && n > best) { best = n; g = starts[k]; }
    }
    return g;
}

// a page is listed unless its group is collapsed; the open page always is
function pageShown(starts, collapsed, i, current) {
    if (i === current) return true;
    const g = groupOf(starts, i);
    return !g || !has(collapsed, g);
}

function has(list, key) {
    return Array.isArray(list) && list.indexOf(key) >= 0;
}

function toggle(list, key) {
    const out = [];
    for (const x of Array.isArray(list) ? list : [])
        if (typeof x === "string" && x && out.indexOf(x) < 0 && x !== key) out.push(x);
    if (key && !has(list, key)) out.push(key);
    return out;
}

if (typeof module !== "undefined") module.exports = { groupOf, pageShown, has, toggle };
