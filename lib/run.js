const MAX = 100;
const LONG = 2000;

function secret(cmd) { return /^\s/.test(String(cmd || "")); }
function _clean(c) { return typeof c === "string" ? c.trim() : ""; }

function normalise(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const x of list) {
        const c = _clean(x);
        if (c && c.length <= LONG && out.indexOf(c) < 0 && out.length < MAX) out.push(c);
    }
    return out;
}
function parseHistory(text) {
    try { return normalise(JSON.parse(text)); } catch (e) { return []; }
}
function remember(list, cmd) {
    const c = _clean(cmd), l = normalise(list);
    if (!c || secret(cmd) || c.length > LONG) return l;
    return [c].concat(l.filter(x => x !== c)).slice(0, MAX);
}
function forget(list, cmd) { return normalise(list).filter(x => x !== cmd); }

function runArgv(cmd) {
    const c = _clean(cmd);
    return c ? ["sh", "-c", c] : null;
}
function holdArgv(cmd) {
    const c = _clean(cmd);
    if (!c) return null;
    return ["sh", "-c", 'sh -c "$1"; s=$?; printf "\\n[%s] Enter…" "$s"; read -r _', "sh", c];
}

function matches(list, term) {
    const words = String(term || "").toLowerCase().split(/\s+/).filter(w => w);
    return normalise(list).filter(c => { const l = c.toLowerCase(); return words.every(w => l.indexOf(w) >= 0); });
}

if (typeof module !== "undefined") module.exports = { MAX, LONG, secret, normalise, parseHistory, remember, forget, runArgv, holdArgv, matches };
