// 6.126: shell history for the launcher's "/hist" (docs/6.126-shell-history.md) — fish, bash, zsh; newest
// first, each command once. Read only when that mode opens (services/ShellHistory.qml); Enter copies.
// zsh writes non-ASCII "metafied" (its own byte escaping): such commands may show garbled.

const MAX = 2000;

// the last lines of each history file there is, after "@@<shell>" (a file not ending in a newline gets one)
const LIST_SH = 'sec() { [ -r "$2" ] || return 1; echo "@@$1"; tail -n "$3" -- "$2"; [ -z "$(tail -c 1 -- "$2")" ] || echo; }; ' +
    'sec fish "${XDG_DATA_HOME:-$HOME/.local/share}/fish/fish_history" 20000; ' +
    'sec bash "$HOME/.bash_history" 5000; ' +
    'for z in "${ZDOTDIR:-$HOME}/.zsh_history" "$HOME/.histfile"; do sec zsh "$z" 5000 && break; done; true';

function parseFish(text) {
    const out = [];
    let cur = null;
    for (const l of String(text || "").split("\n")) {
        const m = /^- cmd: ?(.*)$/.exec(l);
        if (m) {
            cur = { cmd: m[1].replace(/\\(\\|n)/g, (_, c) => c === "n" ? "\n" : "\\"), when: 0 };
            out.push(cur);
            continue;
        }
        const w = /^ {2}when: (\d+)$/.exec(l);
        if (w && cur) cur.when = Number(w[1]);
    }
    return out;
}
function parseBash(text) {
    const out = [];
    let when = 0;
    for (const l of String(text || "").split("\n")) {
        const t = /^#(\d+)$/.exec(l);
        if (t) { when = Number(t[1]); continue; }
        if (l.trim() === "") continue;
        out.push({ cmd: l, when });
        when = 0;
    }
    return out;
}
function parseZsh(text) {
    const out = [];
    let cur = null;   // a command still going on (its line ended in "\")
    for (const l of String(text || "").split("\n")) {
        if (cur) {
            const more = l.endsWith("\\");
            cur.cmd += "\n" + (more ? l.slice(0, -1) : l);
            if (!more) cur = null;
            continue;
        }
        if (l.trim() === "") continue;
        const m = /^: (\d+):\d+;(.*)$/.exec(l);
        const e = m ? { cmd: m[2], when: Number(m[1]) } : { cmd: l, when: 0 };
        if (e.cmd.endsWith("\\")) { e.cmd = e.cmd.slice(0, -1); cur = e; }
        out.push(e);
    }
    return out;
}
const PARSERS = { fish: parseFish, bash: parseBash, zsh: parseZsh };

// → [{ cmd, when, shell }]: timed ones newest first, then the untimed ones (later in a file = newer)
function parse(text) {
    const timed = [], untimed = [];
    for (const part of String(text || "").split(/^@@/m)) {
        const nl = part.indexOf("\n");
        const shell = nl < 0 ? part : part.slice(0, nl);
        if (!PARSERS[shell]) continue;
        for (const e of PARSERS[shell](part.slice(nl + 1))) {
            if (e.cmd.trim() === "") continue;
            (e.when > 0 ? timed : untimed).push({ cmd: e.cmd, when: e.when, shell });
        }
    }
    timed.sort((a, b) => b.when - a.when);
    const seen = Object.create(null), out = [];
    for (const e of timed.concat(untimed.reverse())) {
        if (seen[e.cmd]) continue;
        seen[e.cmd] = true;
        out.push(e);
        if (out.length >= MAX) break;
    }
    return out;
}

if (typeof module !== "undefined") module.exports = { MAX, LIST_SH, parseFish, parseBash, parseZsh, parse };
