// niri autostart lines (spawn-at-startup / spawn-sh-at-startup), line-based so comments stay.
// Disabled = commented out with "// " (kept in the file, can be turned back on).
const RE = /^(\s*)(\/\/\s*)?(spawn(-sh)?-at-startup)\s+(.+?)\s*$/;

function _unquote(tok) {
    return /^".*"$/.test(tok) ? tok.slice(1, -1).replace(/\\(["\\])/g, "$1") : tok;
}
function _tokens(rest) {
    const out = [];
    const re = /"((?:[^"\\]|\\.)*)"|(\S+)/g;
    let m;
    while ((m = re.exec(rest))) {
        if (m[1] === undefined && m[2].startsWith("//")) break;   // a comment (a "//" in quotes is not: audit 4 R1#M3)
        out.push(m[1] !== undefined ? '"' + m[1] + '"' : m[2]);
    }
    return out;
}

function entries(text) {
    const out = [];
    String(text).split("\n").forEach((l, i) => {
        const m = RE.exec(l);
        if (!m) return;
        const toks = _tokens(m[5]);
        out.push({ line: i, enabled: !m[2], sh: !!m[4], cmd: toks.map(_unquote).join(" ") });
    });
    return out;
}

function setEnabled(text, line, on) {
    const ls = String(text).split("\n");
    const m = RE.exec(ls[line] || "");
    if (!m) return text;
    ls[line] = m[1] + (on ? "" : "// ") + ls[line].slice(m[1].length + (m[2] ? m[2].length : 0));
    return ls.join("\n");
}

function remove(text, line) {
    const ls = String(text).split("\n");
    if (!RE.test(ls[line] || "")) return text;
    ls.splice(line, 1);
    return ls.join("\n");
}

// Adds `spawn-sh-at-startup "<cmd>"` (shell form, so any command line works), indented like
// the existing entries.
function add(text, cmd) {
    const s = String(text);
    const ind = (entries(s).length ? RE.exec(s.split("\n")[entries(s)[0].line])[1] : "");
    const line = ind + 'spawn-sh-at-startup "' + String(cmd).replace(/(["\\])/g, "\\$1") + '"';
    return (s && !s.endsWith("\n") ? s + "\n" : s) + line + "\n";
}

if (typeof module !== "undefined") module.exports = { entries, setEnabled, remove, add };
