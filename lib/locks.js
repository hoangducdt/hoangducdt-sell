function ledPaths(text) {
    return String(text || "").split("\n").map(l => l.trim()).filter(l => l)
        .map(p => ({ key: /::capslock\//.test(p) ? "caps" : /::numlock\//.test(p) ? "num" : /::scrolllock\//.test(p) ? "scroll" : "", path: p }))
        .filter(x => x.key);
}

function onePerKey(paths) {
    const seen = {};
    return (paths || []).filter(p => !seen[p.key] && (seen[p.key] = true));
}

function state(vals) {
    const out = { caps: false, num: false, scroll: false };
    for (const v of vals || []) if (parseInt(v.text, 10) > 0) out[v.key] = true;
    return out;
}

const INPUT_IDLE_S = 5;
function pollInterval(idle) { return idle ? 5000 : 400; }

function chipKeys(st) {
    st = st || {};
    return [{ key: "num", label: "1" }, { key: "caps", label: "A" }, { key: "scroll", label: "S" }].map(k => ({ key: k.key, label: k.label, on: st[k.key] === true }));
}

if (typeof module !== "undefined") module.exports = { ledPaths, onePerKey, state, chipKeys, INPUT_IDLE_S, pollInterval };
