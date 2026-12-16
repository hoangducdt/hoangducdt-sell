// 6.111: a shell command typed in the launcher ("$ cmd", services/RunHistory.qml): Enter runs it in the
// background (sh -c, from the home folder), Ctrl+Enter in the terminal, which stays open after it with
// its exit status. The commands run are remembered (newest first); one typed with a leading space is
// not (as HISTCONTROL=ignorespace). Plain functions (no .pragma): also loaded by node for the tests.

const MAX = 100;        // commands remembered
const LONG = 2000;      // longer ones are run but not kept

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
// for the terminal: run, show "[status]", wait for Enter (the command is $1, never pasted into the script)
function holdArgv(cmd) {
    const c = _clean(cmd);
    if (!c) return null;
    return ["sh", "-c", 'sh -c "$1"; s=$?; printf "\\n[%s] Enter…" "$s"; read -r _', "sh", c];
}

// the remembered commands holding every word typed (any case)
function matches(list, term) {
    const words = String(term || "").toLowerCase().split(/\s+/).filter(w => w);
    return normalise(list).filter(c => { const l = c.toLowerCase(); return words.every(w => l.indexOf(w) >= 0); });
}

if (typeof module !== "undefined") module.exports = { MAX, LONG, secret, normalise, parseHistory, remember, forget, runArgv, holdArgv, matches };
