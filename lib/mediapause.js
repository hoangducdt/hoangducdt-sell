const START = { away: false, locked: false, asleep: false, list: [] };

function step(st, ev, players, o) {
    const n = { away: st.away, locked: st.locked, asleep: st.asleep, list: st.list };
    if (ev === "lock") n.locked = true;
    else if (ev === "unlock") n.locked = false;
    else if (ev === "sleep") n.asleep = true;
    else if (ev === "wake") n.asleep = false;
    const playing = key => players.some(p => p.key === key && p.playing);
    const out = { st: n, pause: [], resume: [] };
    n.away = n.locked || n.asleep;
    if (ev === "lock" || ev === "sleep") {
        if (!o.pause) return out;
        out.pause = players.filter(p => p.playing && !n.list.some(x => x.key === p.key)).map(p => p.key);
        n.list = n.list.concat(out.pause.map(key => ({ key: key, quiet: false })));
        return out;
    }
    n.list = n.list.filter(x => !(x.quiet && playing(x.key))).map(x => ({ key: x.key, quiet: x.quiet || !playing(x.key) }));
    if (n.away) return out;
    if (st.away && o.resume) out.resume = n.list.filter(x => players.some(p => p.key === x.key && !p.playing)).map(x => x.key);
    n.list = [];
    return out;
}

if (typeof module !== "undefined") module.exports = { START, step };
