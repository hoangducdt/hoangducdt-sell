function parse(text) {
    const s = String(text);
    let i = 0;
    const ws = () => {
        for (;;) {
            const c = s[i];
            if (c === " " || c === "\t" || c === "\r") { i++; continue; }
            if (c === "\\" && s[i + 1] === "\n") { i += 2; continue; }
            if (c === "/" && s[i + 1] === "*") {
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
            let lastEnd = i;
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
                if (d === "/" && s[i + 1] === "-") { i += 2; ws(); token(); lastEnd = i; continue; }
                const t = token();
                if (s[i] === "=") { i++; node.props[t] = token(); } else if (t) node.args.push(t); else i++;
                lastEnd = i;
            }
            while (node.headEnd > node.start && /[ \t]/.test(s[node.headEnd - 1])) node.headEnd--;
            if (!skip && node.name) out.push(node);
        }
    };
    return nodes(false);
}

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

function setValue(text, path, raw) {
    const s = String(text);
    const n = find(parse(s), path);
    if (!n) return s;
    const nameEnd = n.start + (s.slice(n.start).match(/^("[^"]*"|\S+?)(?=[\s{};]|$)/) || [n.name])[0].length;
    const v = String(raw || "").trim();
    const head = (v ? " " + v : "") + (n.open >= 0 ? " " : "");
    return s.slice(0, nameEnd) + head + s.slice(n.open >= 0 ? n.open : n.headEnd);
}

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

function add(text, parentPath, line) {
    const s = String(text);
    const p = find(parse(s), parentPath);
    if (!p) return s;
    const ind = _indentOf(s, p.start);
    const inner = ind + "    ";
    if (p.open < 0) {
        return s.slice(0, p.end) + " {\n" + inner + line + "\n" + ind + "}" + s.slice(p.end);
    }
    const body = s.slice(p.open + 1, p.close);
    if (!/\n/.test(body)) {
        const items = body.trim();
        return s.slice(0, p.open) + "{\n" + (items ? inner + items + "\n" : "") + inner + line + "\n" + ind + s.slice(p.close);
    }
    const cl = _lineStart(s, p.close);
    const beforeClose = s.slice(cl, p.close);
    if (/^[ \t]*$/.test(beforeClose)) return s.slice(0, cl) + inner + line + "\n" + s.slice(cl);
    return s.slice(0, p.close) + "\n" + inner + line + "\n" + ind + s.slice(p.close);
}


function kdlString(raw) {
    const s = String(raw);
    const r = /^(?:r(#*)|(#+))"([\s\S]*)"(?:\1|\2)$/.exec(s);
    if (r && (r[1] !== undefined || r[2])) return r[3];
    if (s.length < 2 || s[0] !== '"' || s[s.length - 1] !== '"') return s;
    const t = s.slice(1, -1), E = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", s: " ", "\\": "\\", '"': '"', "/": "/" };
    let out = "";
    for (let i = 0; i < t.length; i++) {
        if (t[i] !== "\\") { out += t[i]; continue; }
        const c = t[i + 1], u = c === "u" ? /^\{([0-9a-fA-F]{1,6})\}/.exec(t.slice(i + 2)) : null;
        if (u && parseInt(u[1], 16) <= 0x10ffff) { out += String.fromCodePoint(parseInt(u[1], 16)); i += 2 + u[0].length - 1; }
        else if (c !== undefined && Object.prototype.hasOwnProperty.call(E, c)) { out += E[c]; i++; }
        else out += "\\";
    }
    return out;
}

if (typeof module !== "undefined") module.exports = { kdlString, parse, find, valueText, setValue, remove, add };
