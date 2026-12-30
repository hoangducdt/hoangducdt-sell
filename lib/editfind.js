const MODES = ["normal", "extended", "regex"];

function unslash(text) {
    return String(text).replace(/\\(n|r|t|0|\\|x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4})/g, (m, k) => {
        if (k === "n") return "\n";
        if (k === "r") return "\r";
        if (k === "t") return "\t";
        if (k === "0") return "\0";
        if (k === "\\") return "\\";
        return String.fromCharCode(parseInt(k.slice(1), 16));
    });
}
function _regexp(source, flags) { try { return new RegExp(source, flags + "u"); } catch (e) { return new RegExp(source, flags); } }
function _within(text, i) { const a = text.charCodeAt(i - 1), b = text.charCodeAt(i); return a >= 0xd800 && a < 0xdc00 && b >= 0xdc00 && b < 0xe000; }
function compile(text, o) {
    const mode = o && o.mode || "normal";
    if (!text) return { ok: false, error: "", empty: true };
    let source = text;
    if (mode !== "regex") source = (mode === "extended" ? unslash(text).replace(/\r\n?/g, "\n") : text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    try {
        const multi = mode === "regex" ? /\\n|\\r|\\s|\[\^|\n/.test(text) && /\\n|\\r|\n/.test(text) : source.indexOf("\n") >= 0;
        return { ok: true, error: "", re: _regexp(source, "gm" + (o && o.caseful ? "" : "i")), multi, whole: !!(o && o.whole), mode };
    } catch (e) {
        return { ok: false, error: String(e.message || e), empty: false };
    }
}
function _wordy(ch) { return ch !== undefined && ch !== "" && !/[\s!-/:-@[-^`{-~]/.test(ch); }
function inText(q, text, from, limit) {
    const out = [];
    q.re.lastIndex = from || 0;
    let m;
    while ((m = q.re.exec(text)) !== null) {
        const a = m.index, b = a + m[0].length;
        if (b === a) q.re.lastIndex = a + (text.charCodeAt(a) >= 0xd800 && text.charCodeAt(a) < 0xdc00 ? 2 : 1);
        if (q.whole && (_wordy(text[a]) && _wordy(text[a - 1]) || _wordy(text[b - 1]) && _wordy(text[b]))) continue;
        if (_within(text, a) || _within(text, b)) continue;
        out.push({ a, b, m });
        if (limit && out.length >= limit) break;
        if (a >= text.length) break;
    }
    return out;
}
function _offsets(lines) {
    const at = new Array(lines.length);
    let n = 0;
    for (let i = 0; i < lines.length; i++) { at[i] = n; n += lines[i].length + 1; }
    return at;
}
function _place(at, n) {
    let lo = 0, hi = at.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (at[mid] <= n) lo = mid; else hi = mid - 1; }
    return { l: lo, c: n - at[lo] };
}
function all(q, lines, o) {
    const out = [], limit = o && o.limit || Infinity, range = o && o.range;
    const inside = r => !range || (r.a.l > range.a.l || r.a.l === range.a.l && r.a.c >= range.a.c) && (r.b.l < range.b.l || r.b.l === range.b.l && r.b.c <= range.b.c);
    if (!q.ok) return out;
    if (q.multi) {
        const at = _offsets(lines);
        for (const x of inText(q, lines.join("\n"), 0, limit)) {
            const r = { a: _place(at, x.a), b: _place(at, x.b), m: x.m };
            if (inside(r)) out.push(r);
        }
        return out;
    }
    const first = range ? range.a.l : 0, last = range ? range.b.l : lines.length - 1;
    for (let l = first; l <= last && out.length < limit; l++) {
        for (const x of inText(q, lines[l], 0, limit - out.length)) {
            const r = { a: { l, c: x.a }, b: { l, c: x.b }, m: x.m };
            if (inside(r)) out.push(r);
        }
    }
    return out;
}
function next(q, lines, p, back) {
    if (!q.ok) return null;
    if (q.multi) {
        const list = all(q, lines);
        const after = r => r.a.l > p.l || r.a.l === p.l && r.a.c >= p.c, before = r => r.b.l < p.l || r.b.l === p.l && r.b.c <= p.c;
        if (!list.length) return null;
        return back ? list.slice().reverse().find(before) || list[list.length - 1] : list.find(after) || list[0];
    }
    const n = lines.length;
    for (let i = 0; i <= n; i++) {
        const l = ((p.l + (back ? -i : i)) % n + n) % n;
        let list = inText(q, lines[l], 0, 0);
        if (i === 0) list = list.filter(x => back ? x.b <= p.c && x.a < p.c : x.a >= p.c);
        const x = back ? list[list.length - 1] : list[0];
        if (x) return { a: { l, c: x.a }, b: { l, c: x.b }, m: x.m };
    }
    return null;
}
function filled(q, template, m) {
    if (q.mode === "normal") return template;
    if (q.mode === "extended") return unslash(template);
    return unslash(template.replace(/\$(\$|&|\d{1,2})/g, (whole, k) => {
        if (k === "$") return "$";
        const got = k === "&" ? m[0] : Number(k) < m.length ? m[Number(k)] ?? "" : whole;
        return got.replace(/\\/g, "\\\\");
    }));
}
function edits(q, lines, template, range) {
    return all(q, lines, { range }).map(r => ({ from: r.a, to: r.b, text: filled(q, template, r.m).replace(/\r\n?/g, "\n") }));
}
function hits(q, line) { return q && q.ok && !q.multi ? inText(q, line.length > 20000 ? line.slice(0, 20000) : line, 0, 500).filter(x => x.b > x.a) : []; }

function grepArgs(text, folder, o) {
    const args = ["--recursive", "--line-number", "--null", "--binary-files=without-match", "--exclude-dir=.git", "--color=never", "--max-count=1000", o.mode === "regex" ? "--perl-regexp" : "--fixed-strings"];
    if (!o.caseful) args.push("--ignore-case");
    if (o.whole) args.push("--word-regexp");
    for (const g of String(o.files || "").split(/[\s;,]+/)) if (g) args.push("--include=" + g);
    return args.concat("--regexp=" + (o.mode === "extended" ? unslash(text) : text), "--", folder);
}
function grepFiles(text, folder, o) { return ["--files-with-matches"].concat(grepArgs(text, folder, o)); }
function lineRows(q, lines, limit) {
    const rows = [];
    let was = -1;
    for (const r of all(q, lines, { limit: limit * 20 })) {
        if (r.a.l === was) continue;
        was = r.a.l;
        rows.push({ line: was, text: lines[was].trim().slice(0, 300) });
        if (rows.length >= limit) break;
    }
    return rows;
}
function grepRows(out, folder) {
    const rows = [];
    for (const line of String(out).split("\n")) {
        const z = line.indexOf("\0"), c = line.indexOf(":", z);
        if (z < 0 || c < 0) continue;
        const file = line.slice(0, z);
        rows.push({ file, name: file.indexOf(folder.replace(/\/*$/, "/")) === 0 ? file.slice(folder.replace(/\/*$/, "/").length) : file, line: Number(line.slice(z + 1, c)) - 1, text: line.slice(c + 1).trim().slice(0, 300) });
    }
    return rows;
}

if (typeof module !== "undefined")
    module.exports = { MODES, unslash, compile, all, next, filled, edits, hits, grepArgs, grepFiles, lineRows, grepRows };
