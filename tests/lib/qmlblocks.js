// The QML block reader the source tests share (audit 10 R1#13: it was copied four times, and a gap
// fixed in one copy stayed in the others — audit 10 R1#3 / R1#7). Strings ("…", '…', `…`) and comments
// (// …, /* … */) never count as braces.
//   blocks(src, kinds)  every `Kind {` / `Kind on prop {` block (kinds: a regex alternation, default any
//                       capitalised type): { kind, line, start, brace, end, body, own }
//                       body: from the type name to the closing brace; own: the block's direct text,
//                       nested blocks cut out (strings and comments kept)
//   ancestorsAt(src, pos)  the blocks around a position, innermost last: { kind, brace, own }
"use strict";

function skipString(s, i) { const q = s[i]; i++; while (i < s.length && s[i] !== q) { if (s[i] === "\\") i++; i++; } return i + 1; }
// past the comment that starts at i, or i itself when none does
function skipComment(s, i) {
    if (s[i] !== "/") return i;
    if (s[i + 1] === "/") { const j = s.indexOf("\n", i); return j < 0 ? s.length : j; }
    if (s[i + 1] === "*") { const j = s.indexOf("*/", i + 2); return j < 0 ? s.length : j + 2; }
    return i;
}
// the block whose "{" is at `brace`: its own text and the index after its "}"
function blockAt(src, brace) {
    let i = brace + 1, d = 1, own = "";
    while (i < src.length && d) {
        const c = src[i];
        if (c === '"' || c === "'" || c === "`") { const j = skipString(src, i); if (d === 1) own += src.slice(i, j); i = j; continue; }
        const k = skipComment(src, i);
        if (k !== i) { if (d === 1) own += src.slice(i, k); i = k; continue; }
        if (c === "{") d++; else if (c === "}") d--;
        if (d === 1 && c !== "}") own += c;
        i++;
    }
    return { own, end: i };
}
function blocks(src, kinds) {
    const out = [], re = new RegExp("\\b(" + (kinds || "[A-Z]\\w*") + ")(?:\\s+on\\s+[\\w.]+)?\\s*\\{", "g");
    let m;
    while ((m = re.exec(src))) {
        const brace = m.index + m[0].length - 1, b = blockAt(src, brace);
        out.push({ kind: m[1], line: src.slice(0, m.index).split("\n").length, start: m.index, brace, end: b.end, body: src.slice(m.index, b.end), own: b.own });
    }
    return out;
}
function ancestorsAt(src, pos) {
    const st = [];
    for (let i = 0; i < pos; i++) {
        const c = src[i];
        if (c === '"' || c === "'" || c === "`") { i = skipString(src, i) - 1; continue; }
        const k = skipComment(src, i);
        if (k !== i) { i = k - 1; continue; }
        if (c === "{") st.push({ kind: (/([A-Za-z_][\w.]*)(?:\s+on\s+[\w.]+)?\s*$/.exec(src.slice(Math.max(0, i - 80), i)) || [])[1] || "", brace: i });
        else if (c === "}") st.pop();
    }
    return st.map(a => ({ kind: a.kind, brace: a.brace, own: blockAt(src, a.brace).own }));
}

module.exports = { blocks, ancestorsAt, blockAt, skipString, skipComment };
