// Which MPRIS player the media card / tab / bar controls (5.78) — several players at once (a browser tab
// and a music app) used to mean "whichever plays, else the first", with no way to choose.
// players: [{ key (D-Bus name), identity, playing }] in Mpris order.
// chosen: the key picked in the UI this session ("" = none) · pinned: an identity kept in the config
// (media.pinnedPlayer, "" = none). Order: pinned (when present) > chosen (when present) > a playing one > the first.
// Returns the index into players, -1 when there is none.
function pick(players, chosen, pinned) {
    const list = Array.isArray(players) ? players : [];
    if (!list.length) return -1;
    const norm = s => String(s || "").trim().toLowerCase();
    if (pinned) {
        const i = list.findIndex(p => p && norm(p.identity) === norm(pinned));
        if (i >= 0) return i;
    }
    if (chosen) {
        const i = list.findIndex(p => p && p.key === chosen);
        if (i >= 0) return i;
    }
    const playing = list.findIndex(p => p && p.playing);
    return playing >= 0 ? playing : 0;
}

// The next / previous player's key after the current index (wraps), "" when there is no other.
function cycle(players, index, dir) {
    const list = Array.isArray(players) ? players : [];
    if (list.length < 2) return "";
    const n = list.length;
    const i = ((index < 0 ? 0 : index) + (dir < 0 ? -1 : 1) + n) % n;
    return list[i].key;
}

if (typeof module !== "undefined") module.exports = { pick, cycle };
