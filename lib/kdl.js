// Minimal KDL reader/editor for niri configs. Parses nodes with source offsets so edits are
// made in place: comments, blank lines and formatting elsewhere are kept byte for byte.
// Node: { name, args: [raw], props: { key: raw }, start, headEnd, end, open, close, children }
//   start..end   whole node text (end = after its `}` or after the last value)
//   open/close   offsets of `{` / `}` when it has a block

function parse(text) {
    const s = String(text);
    let i = 0;
    const ws = () => {
        for (;;) {
            const c = s[i];
            if (c === " " || c === "\t" || c === "\r") { i++; continue; }
            if (c === "\\" && s[i + 1] === "\n") { i += 2; continue; }       // line continuation
            if (c === "/" && s[i + 1] === "*") {                                // block comments nest
                let d = 1; i += 2;
                while (i < s.length && d) {
                    if (s[i] === "/" && s[i + 1] === "*") { d++; i += 2; }
                    else if (s[i] === "*" && s[i + 1] === "/") { d--; i += 2; }
                    else i++;
                }
                continue;
            }
            if (c === "/" && s[i + 1] === "/") { while (i < s.length && s[i] !== "\n") i++; continue; }
            return;
        }
    };
    // raw token: "string", """multi-line""", r#"raw"# (KDL v1) / #"raw"# (v2), or a bare word
    const token = () => {
        const st = i;
        if (s.startsWith('"""', i)) { const j = s.indexOf('"""', i + 3); i = j < 0 ? s.length : j + 3; return s.slice(st, i); }
        if (s[i] === "#" && /^#+"/.test(s.slice(i, i + 64))) {
            let h = 0; while (s[i] === "#") { h++; i++; }
            const ml = s.startsWith('"""', i), q = ml ? '"""' : '"', end = q + "#".repeat(h);
            const j = s.indexOf(end, i + q.length); i = j < 0 ? s.length : j + end.length; return s.slice(st, i);
        }
        if (s[i] === '"') { i++; while (i < s.length && s[i] !== '"') { if (s[i] === "\\") i++; i++; } i++; return s.slice(st, i); }
        if (s[i] === "r" && (s[i + 1] === '"' || s[i + 1] === "#")) {
            let h = 0; i++; while (s[i] === "#") { h++; i++; }
            const end = '"' + "#".repeat(h); i++;
            const j = s.indexOf(end, i); i = j < 0 ? s.length : j + end.length; return s.slice(st, i);
        }
        while (i < s.length && !/[\s{};=]/.test(s[i]) && !(s[i] === "/" && (s[i + 1] === "/" || s[i + 1] === "*"))) i++;
        return s.slice(st, i);
    };
    const nodes = (closing) => {
        const out = [];
        for (;;) {
            ws();
            if (i >= s.length) return out;
            const c = s[i];
            if (c === "\n" || c === ";") { i++; continue; }
            if (c === "}") { if (closing) return out; i++; continue; }
            let skip = false;
            if (c === "/" && s[i + 1] === "-") { skip = true; i += 2; ws(); }
            const node = { name: "", args: [], props: {}, start: i, headEnd: 0, end: 0, open: -1, close: -1, children: [] };
            node.name = token().replace(/^"|"$/g, "");
            let lastEnd = i;                                    // end of the last value token
            for (;;) {
                ws();
                const d = s[i];
                if (i >= s.length || d === "\n" || d === ";" || d === "}") { node.headEnd = lastEnd; node.end = lastEnd; break; }
                if (d === "{") {
                    node.headEnd = i; node.open = i; i++;
                    node.children = nodes(true);
                    node.close = i; i++; node.end = i;
                    break;
                }
                if (d === "/" && s[i + 1] === "-") { i += 2; ws(); token(); lastEnd = i; continue; }   // slashdash value
                const t = token();
                if (s[i] === "=") { i++; node.props[t] = token(); } else if (t) node.args.push(t); else i++;
                lastEnd = i;
            }
            // trim trailing spaces from the head span
            while (node.headEnd > node.start && /[ \t]/.test(s[node.headEnd - 1])) node.headEnd--;
            if (!skip && node.name) out.push(node);
        }
    };
    return nodes(false);
}

// path: ["layout", "gaps"] or with duplicates: ["layout", "preset-column-widths", ["proportion", 1]]
function find(tree, path) {
    let list = tree, node = null;
    for (const p of path) {
        const [name, idx] = Array.isArray(p) ? p : [p, 0];
        node = list.filter(n => n.name === name)[idx] || null;
        if (!node) return null;
        list = node.children;
    }
    return node;
}

function valueText(node) {
    if (!node) return "";
    return node.args.concat(Object.keys(node.props).map(k => k + "=" + node.props[k])).join(" ");
}

const _lineStart = (s, at) => s.lastIndexOf("\n", at - 1) + 1;
const _indentOf = (s, at) => { const ls = _lineStart(s, at); return /^[ \t]*/.exec(s.slice(ls))[0]; };

// Replace the node's values (between its name and `{`/end of line); trailing comments stay.
function setValue(text, path, raw) {
    const s = String(text);
    const n = find(parse(s), path);
    if (!n) return s;
    const nameEnd = n.start + (s.slice(n.start).match(/^("[^"]*"|\S+?)(?=[\s{};]|$)/) || [n.name])[0].length;
    const v = String(raw || "").trim();
    const head = (v ? " " + v : "") + (n.open >= 0 ? " " : "");
    return s.slice(0, nameEnd) + head + s.slice(n.open >= 0 ? n.open : n.headEnd);
}

// Remove the node; when it sits alone on its line(s), the whole lines go (with its comment).
function remove(text, path) {
    const s = String(text);
    const n = find(parse(s), path);
    if (!n) return s;
    const ls = _lineStart(s, n.start);
    const aloneBefore = /^[ \t]*$/.test(s.slice(ls, n.start));
    let le = s.indexOf("\n", n.end);
    if (le < 0) le = s.length;
    const rest = s.slice(n.end, le);
    const onlyCommentAfter = /^[ \t]*(\/\/[^\r]*)?\r?$/.test(rest);
    if (aloneBefore && onlyCommentAfter) return s.slice(0, ls) + s.slice(Math.min(s.length, le + 1));
    return s.slice(0, n.start) + s.slice(n.end).replace(/^[ \t]*;?/, "");
}

// Add a line inside the parent's block (before its `}`), indented one level deeper.
function add(text, parentPath, line) {
    const s = String(text);
    const p = find(parse(s), parentPath);
    if (!p) return s;
    const ind = _indentOf(s, p.start);
    const inner = ind + "    ";
    if (p.open < 0) {                                       // no block yet: give it one
        return s.slice(0, p.end) + " {\n" + inner + line + "\n" + ind + "}" + s.slice(p.end);
    }
    const body = s.slice(p.open + 1, p.close);
    if (!/\n/.test(body)) {                                  // `{}` or `{ a }` on one line
        const items = body.trim();
        return s.slice(0, p.open) + "{\n" + (items ? inner + items + "\n" : "") + inner + line + "\n" + ind + s.slice(p.close);
    }
    const cl = _lineStart(s, p.close);
    const beforeClose = s.slice(cl, p.close);
    if (/^[ \t]*$/.test(beforeClose)) return s.slice(0, cl) + inner + line + "\n" + s.slice(cl);
    return s.slice(0, p.close) + "\n" + inner + line + "\n" + ind + s.slice(p.close);
}

if (typeof module !== "undefined") module.exports = { parse, find, valueText, setValue, remove, add };
