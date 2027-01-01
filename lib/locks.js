function ledPaths(text) {
    return String(text || "").split("\n").map(l => l.trim()).filter(l => l)
        .map(p => ({ key: /::capslock\//.test(p) ? "caps" : /::numlock\//.test(p) ? "num" : /::scrolllock\//.test(p) ? "scroll" : "", path: p }))
        .filter(x => x.key);
}

function onePerKey(paths) {
    const seen = {};
    return (paths || []).filter(p => !seen[p.key] && (seen[p.key] = true));
}

function state(vals, last) {
    const out = { caps: false, num: false, scroll: false };
    for (const k of Object.keys(out)) {
        const read = (vals || []).filter(v => v.key === k).map(v => parseInt(v.text, 10)).filter(n => !isNaN(n));
        out[k] = read.length ? read.some(n => n > 0) : !!(last && last[k]);
    }
    return out;
}

const HOLD_MS = 300;
const SETTLE_POLL_MS = 60;
function _same(a, b) { return !!a && !!b && a.caps === b.caps && a.num === b.num && a.scroll === b.scroll; }
function settle(track, seen, now) {
    const t = track || {};
    if (!_same(t.seen, seen)) return { seen, since: now, shown: t.shown };
    return { seen, since: t.since, shown: now - t.since >= HOLD_MS ? seen : t.shown };
}
function unsettled(track) { return !!track && !!track.seen && !_same(track.seen, track.shown); }

const INPUT_IDLE_S = 5;
function pollInterval(idle, pending) { return pending ? SETTLE_POLL_MS : idle ? 5000 : 400; }

function chipKeys(st) {
    st = st || {};
    return [{ key: "num", label: "1" }, { key: "caps", label: "A" }, { key: "scroll", label: "S" }].map(k => ({ key: k.key, label: k.label, on: st[k.key] === true }));
}

if (typeof module !== "undefined") module.exports = { ledPaths, onePerKey, state, settle, unsettled, chipKeys, INPUT_IDLE_S, pollInterval };
