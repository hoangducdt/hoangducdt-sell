function pick(players, chosen, pinned) {
    const list = Array.isArray(players) ? players : [];
    if (!list.length) return -1;
    const norm = s => String(s || "").trim().toLowerCase();
    if (pinned) {
        const own = p => p && norm(p.identity) === norm(pinned);
        const c = chosen ? list.findIndex(p => own(p) && p.key === chosen) : -1;
        if (c >= 0) return c;
        const i = list.findIndex(own);
        if (i >= 0) return i;
    }
    if (chosen) {
        const i = list.findIndex(p => p && p.key === chosen);
        if (i >= 0) return i;
    }
    const playing = list.findIndex(p => p && p.playing);
    return playing >= 0 ? playing : 0;
}

function cycle(players, index, dir) {
    const list = Array.isArray(players) ? players : [];
    if (list.length < 2) return "";
    const n = list.length;
    const i = ((index < 0 ? 0 : index) + (dir < 0 ? -1 : 1) + n) % n;
    return list[i].key;
}

if (typeof module !== "undefined") module.exports = { pick, cycle };
