const MAX_UNDO = 5000;
const TYPING_GAP = 1000;
const TAB = 4;

function split(text) {
    const t = String(text ?? "");
    const at = t.search(/\r|\n/);
    const eol = at < 0 ? "\n" : t[at] === "\n" ? "\n" : t[at + 1] === "\n" ? "\r\n" : "\r";
    return { lines: t.indexOf("\r") < 0 ? t.split("\n") : t.split(/\r\n|\n|\r/), eol };
}
function create(text) {
    const s = split(text);
    return { lines: s.lines, eol: s.eol, undo: [], redo: [], base: 0, saved: 0, next: 1, marks: [], typedAt: 0 };
}
function text(buf) { return buf.lines.join(buf.eol); }
function state(buf) { return buf.undo.length ? buf.undo[buf.undo.length - 1].id : buf.base; }
function dirty(buf) { return state(buf) !== buf.saved; }
function markSaved(buf) { buf.saved = state(buf); buf.typedAt = 0; }
function markLost(buf) { buf.saved = -1; }

function pos(l, c) { return { l, c }; }
function cmp(p, q) { return p.l - q.l || p.c - q.c; }
function caret(l, c) { return { h: pos(l, c), a: pos(l, c), x: -1 }; }
function from(k) { return cmp(k.a, k.h) <= 0 ? k.a : k.h; }
function to(k) { return cmp(k.a, k.h) <= 0 ? k.h : k.a; }
function empty(k) { return cmp(k.a, k.h) === 0; }

function clampPos(buf, p) {
    const l = Math.max(0, Math.min(buf.lines.length - 1, Math.floor(p.l) || 0));
    return pos(l, Math.max(0, Math.min(buf.lines[l].length, Math.floor(p.c) || 0)));
}
function clamp(buf, carets) {
    const out = (carets || []).map(k => ({ h: clampPos(buf, k.h), a: clampPos(buf, k.a), x: k.x ?? -1 }));
    return tidy(out.length ? out : [caret(0, 0)]);
}
function tidy(carets) {
    const list = carets.map((k, i) => ({ k, main: i === carets.length - 1 })).sort((p, q) => cmp(from(p.k), from(q.k)) || cmp(to(p.k), to(q.k)));
    const out = [];
    for (const e of list) {
        const last = out[out.length - 1];
        const meets = last && (cmp(from(e.k), to(last.k)) < 0 || cmp(from(e.k), to(last.k)) === 0 && (empty(e.k) || empty(last.k)));
        if (!meets) { out.push(e); continue; }
        const f = from(last.k), t = cmp(to(e.k), to(last.k)) > 0 ? to(e.k) : to(last.k);
        const back = cmp(e.k.h, e.k.a) < 0 || cmp(last.k.h, last.k.a) < 0;
        last.k = { h: back ? f : t, a: back ? t : f, x: e.k.x };
        last.main = last.main || e.main;
    }
    const i = out.findIndex(e => e.main);
    return out.filter((_, j) => j !== i).concat(out[i]).map(e => e.k);
}
function main(carets) { return carets[carets.length - 1]; }

function textIn(buf, f, t) {
    if (f.l === t.l) return buf.lines[f.l].slice(f.c, t.c);
    return [buf.lines[f.l].slice(f.c)].concat(buf.lines.slice(f.l + 1, t.l), buf.lines[t.l].slice(0, t.c)).join("\n");
}

function _apply(buf, edits) {
    const first = edits[0].from.l, last = edits[edits.length - 1].to.l;
    const out = [], back = [];
    let line = "", at = pos(first, 0);
    for (const e of edits) {
        const old = textIn(buf, e.from, e.to);
        if (e.from.l !== at.l) {
            out.push(line + buf.lines[at.l].slice(at.c));
            for (let l = at.l + 1; l < e.from.l; l++) out.push(buf.lines[l]);
            line = "";
            at = pos(e.from.l, 0);
        }
        line += buf.lines[at.l].slice(at.c, e.from.c);
        const start = pos(first + out.length, line.length);
        const parts = e.text.split("\n");
        for (let i = 0; i < parts.length; i++) {
            if (i > 0) { out.push(line); line = ""; }
            line += parts[i];
        }
        back.push({ from: start, to: pos(first + out.length, line.length), text: old });
        at = e.to;
    }
    out.push(line + buf.lines[at.l].slice(at.c));
    const grown = out.length - (last - first + 1);
    if (buf.marks.length) buf.marks = _shiftMarks(buf.marks, edits, back);
    if (grown === 0) for (let i = 0; i < out.length; i++) buf.lines[first + i] = out[i];
    else buf.lines = buf.lines.slice(0, first).concat(out, buf.lines.slice(last + 1));
    return back;
}
function _shiftMarks(marks, edits, back) {
    const moved = marks.map(m => {
        let shift = 0;
        for (let i = 0; i < edits.length; i++) {
            const e = edits[i];
            if (e.from.l > m || e.from.l === m && e.from.c > 0) break;
            if (e.to.l > m || e.to.l === m && e.from.l < m && e.to.c > 0) return back[i].from.l;
            shift = back[i].to.l - e.to.l;
        }
        return m + shift;
    });
    return moved.filter((m, i) => moved.indexOf(m) === i).sort((a, b) => a - b);
}

function change(buf, carets, edits, after, kind, now) {
    const real = edits.filter(e => e.text !== "" || cmp(e.from, e.to) !== 0);
    if (!real.length) return after ? clamp(buf, after(edits.map(e => ({ from: e.from, to: e.to })))) : carets;
    const back = _apply(buf, edits);
    const now2 = now ?? Date.now();
    const next = clamp(buf, after ? after(back) : back.map(b => caret(b.to.l, b.to.c)));
    const prev = buf.undo[buf.undo.length - 1];
    const joins = kind === "type" && prev && prev.kind === "type" && !buf.redo.length && now2 - buf.typedAt < TYPING_GAP && state(buf) !== buf.saved;
    const id = buf.next++;
    buf.undo.push({ id, group: joins ? prev.group : id, kind: kind || "", edits, back, before: carets, after: next });
    buf.redo = [];
    buf.typedAt = kind === "type" ? now2 : 0;
    if (buf.undo.length > MAX_UNDO) buf.base = buf.undo.shift().id;
    return next;
}
function undo(buf) {
    if (!buf.undo.length) return null;
    const group = buf.undo[buf.undo.length - 1].group;
    let carets = null;
    while (buf.undo.length && buf.undo[buf.undo.length - 1].group === group) {
        const u = buf.undo.pop();
        _apply(buf, u.back);
        buf.redo.push(u);
        carets = u.before;
    }
    buf.typedAt = 0;
    return clamp(buf, carets);
}
function redo(buf) {
    if (!buf.redo.length) return null;
    const group = buf.redo[buf.redo.length - 1].group;
    let carets = null;
    while (buf.redo.length && buf.redo[buf.redo.length - 1].group === group) {
        const u = buf.redo.pop();
        _apply(buf, u.edits);
        buf.undo.push(u);
        carets = u.after;
    }
    buf.typedAt = 0;
    return clamp(buf, carets);
}

function _joiner(code) { return code >= 0x300 && code <= 0x36f || code >= 0xfe00 && code <= 0xfe0f || code === 0x200d; }
function nextCol(line, c) {
    if (c >= line.length) return line.length;
    let n = c + (line.charCodeAt(c) >= 0xd800 && line.charCodeAt(c) < 0xdc00 ? 2 : 1);
    while (n < line.length && _joiner(line.charCodeAt(n))) n++;
    return Math.min(n, line.length);
}
function prevCol(line, c) {
    let n = Math.min(c, line.length) - 1;
    while (n > 0 && _joiner(line.charCodeAt(n))) n--;
    if (n > 0 && line.charCodeAt(n) >= 0xdc00 && line.charCodeAt(n) < 0xe000) n--;
    return Math.max(0, n);
}
function _class(ch) { return /\s/.test(ch) ? 0 : /[!-\/:-@\[-^`{-~]/.test(ch) ? 1 : 2; }
function wordRight(line, c) {
    if (c >= line.length) return line.length;
    const k = _class(line[c]);
    let n = c;
    while (n < line.length && _class(line[n]) === k) n++;
    while (n < line.length && _class(line[n]) === 0) n++;
    return n;
}
function wordLeft(line, c) {
    let n = Math.min(c, line.length);
    while (n > 0 && _class(line[n - 1]) === 0) n--;
    if (n === 0) return 0;
    const k = _class(line[n - 1]);
    while (n > 0 && _class(line[n - 1]) === k) n--;
    return n;
}
function step(buf, p, how) {
    const line = buf.lines[p.l];
    if (how === "right" || how === "wordRight") {
        if (p.c >= line.length) return p.l + 1 < buf.lines.length ? pos(p.l + 1, 0) : p;
        return pos(p.l, how === "right" ? nextCol(line, p.c) : wordRight(line, p.c));
    }
    if (p.c === 0) return p.l > 0 ? pos(p.l - 1, buf.lines[p.l - 1].length) : p;
    return pos(p.l, how === "left" ? prevCol(line, p.c) : wordLeft(line, p.c));
}
function _smartHome(line, c) {
    const lead = /^\s*/.exec(line)[0].length;
    return c === lead ? 0 : lead;
}
function move(buf, carets, how, extend, page) {
    const rows = page || 1;
    return tidy(carets.map(k => {
        let h = k.h, x = -1;
        if (!extend && !empty(k) && (how === "left" || how === "right")) h = how === "left" ? from(k) : to(k);
        else if (how === "up" || how === "down" || how === "pageUp" || how === "pageDown") {
            x = k.x >= 0 ? k.x : seen(buf.lines[h.l], h.c);
            const l = h.l + (how === "up" ? -1 : how === "down" ? 1 : how === "pageUp" ? -rows : rows);
            const at = Math.max(0, Math.min(buf.lines.length - 1, l));
            h = l < 0 ? pos(0, 0) : l >= buf.lines.length ? pos(at, buf.lines[at].length) : pos(at, unseen(buf.lines[at], x));
        } else if (how === "home") h = pos(h.l, _smartHome(buf.lines[h.l], h.c));
        else if (how === "end") h = pos(h.l, buf.lines[h.l].length);
        else if (how === "top") h = pos(0, 0);
        else if (how === "bottom") h = pos(buf.lines.length - 1, buf.lines[buf.lines.length - 1].length);
        else h = step(buf, h, how);
        return { h, a: extend ? k.a : h, x };
    }));
}
function all(buf) { const l = buf.lines.length - 1; return [{ a: pos(0, 0), h: pos(l, buf.lines[l].length), x: -1 }]; }
function wordAt(buf, p) {
    const line = buf.lines[p.l];
    if (!line.length) return caret(p.l, 0);
    const i = Math.min(p.c, line.length - 1), k = _class(line[i]);
    let a = i, b = i;
    while (a > 0 && _class(line[a - 1]) === k) a--;
    while (b < line.length && _class(line[b]) === k) b++;
    return { a: pos(p.l, a), h: pos(p.l, b), x: -1 };
}
function lineAt(buf, l) {
    return { a: pos(l, 0), h: l + 1 < buf.lines.length ? pos(l + 1, 0) : pos(l, buf.lines[l].length), x: -1 };
}
function column(buf, a, h) {
    const x1 = seen(buf.lines[a.l], a.c) + (a.over || 0), x2 = seen(buf.lines[h.l], h.c) + (h.over || 0);
    const out = [], down = h.l >= a.l;
    for (let l = a.l; down ? l <= h.l : l >= h.l; l += down ? 1 : -1)
        out.push({ a: pos(l, unseen(buf.lines[l], x1)), h: pos(l, unseen(buf.lines[l], x2)), x: -1 });
    return out;
}
function addRow(buf, carets, delta) {
    const edge = carets.reduce((b, k) => delta < 0 ? (k.h.l < b.h.l ? k : b) : (k.h.l > b.h.l ? k : b));
    const l = edge.h.l + delta;
    if (l < 0 || l >= buf.lines.length) return carets;
    return tidy(carets.concat(caret(l, unseen(buf.lines[l], seen(buf.lines[edge.h.l], edge.h.c)))));
}

function _sorted(carets) { return carets.slice().sort((p, q) => cmp(from(p), from(q))); }
function insert(buf, carets, t, kind, now) {
    const list = _sorted(carets), s = String(t).replace(/\r\n?/g, "\n");
    const parts = list.length > 1 ? s.replace(/\n$/, "").split("\n") : [];
    const each = parts.length === list.length && kind !== "type";
    return change(buf, carets, list.map((k, i) => ({ from: from(k), to: to(k), text: each ? parts[i] : s })), null, kind, now);
}
const NEAR = 48;
function near(buf, carets) {
    const k = main(carets);
    if (!empty(k)) return "";
    const line = buf.lines[k.h.l];
    let a = Math.max(0, k.h.c - NEAR);
    if (a > 0 && line.charCodeAt(a) >= 0xdc00 && line.charCodeAt(a) < 0xe000) a++;
    return line.slice(a, k.h.c);
}
function retype(buf, carets, was, is, now) {
    let same = 0;
    while (same < was.length && same < is.length && was[same] === is[same]) same++;
    const gone = was.length - same, fresh = is.slice(same);
    if (!gone && !fresh) return null;
    const wider = !gone ? carets : carets.map(k => empty(k) ? { a: pos(k.h.l, Math.max(0, k.h.c - gone)), h: k.h, x: -1 } : k);
    return insert(buf, wider, fresh, "type", now);
}
function newline(buf, carets, now) {
    return change(buf, carets, _sorted(carets).map(k => {
        const f = from(k);
        return { from: f, to: to(k), text: "\n" + /^[ \t]*/.exec(buf.lines[f.l].slice(0, f.c))[0] };
    }), null, "", now);
}
function erase(buf, carets, how, now) {
    const list = tidy(carets.map(k => {
        if (!empty(k)) return k;
        return { a: k.h, h: step(buf, k.h, how), x: -1 };
    }));
    return change(buf, carets, _sorted(list).map(k => ({ from: from(k), to: to(k), text: "" })), null, how === "left" || how === "right" ? "erase" : "", now);
}
function copied(buf, carets) {
    const list = _sorted(carets);
    if (list.every(empty)) return _rows(list).map(l => buf.lines[l] + "\n").join("");
    return list.filter(k => !empty(k)).map(k => textIn(buf, from(k), to(k))).join("\n");
}
function _rows(carets) {
    const out = [];
    for (const k of _sorted(carets)) {
        const end = to(k).l - (to(k).c === 0 && to(k).l > from(k).l ? 1 : 0);
        for (let l = Math.max(from(k).l, out.length ? out[out.length - 1] + 1 : 0); l <= end; l++) out.push(l);
    }
    return out;
}
function _runs(rows) {
    const out = [];
    for (const l of rows) {
        const last = out[out.length - 1];
        if (last && last[1] === l - 1) last[1] = l;
        else out.push([l, l]);
    }
    return out;
}
function cut(buf, carets) {
    if (!carets.every(empty)) return erase(buf, carets, "right");
    const n = buf.lines.length;
    const edits = _runs(_rows(carets)).map(([a, b]) => b + 1 < n ? { from: pos(a, 0), to: pos(b + 1, 0), text: "" }
        : { from: a > 0 ? pos(a - 1, buf.lines[a - 1].length) : pos(0, 0), to: pos(b, buf.lines[b].length), text: "" });
    return change(buf, carets, edits, null, "");
}
function indent(buf, carets) {
    if (carets.every(k => from(k).l === to(k).l)) return insert(buf, carets, "\t", "type");
    const rows = _rows(carets).filter(l => buf.lines[l].length);
    return change(buf, carets, rows.map(l => ({ from: pos(l, 0), to: pos(l, 0), text: "\t" })), () => _shifted(carets, l => rows.indexOf(l) >= 0 ? 1 : 0), "");
}
function outdent(buf, carets) {
    const cutBy = {};
    for (const l of _rows(carets)) {
        const m = /^(\t| {1,4})/.exec(buf.lines[l]);
        if (m) cutBy[l] = m[0].length;
    }
    const rows = Object.keys(cutBy).map(Number).sort((a, b) => a - b);
    return change(buf, carets, rows.map(l => ({ from: pos(l, 0), to: pos(l, cutBy[l]), text: "" })), () => _shifted(carets, l => -(cutBy[l] || 0)), "");
}
function _shifted(carets, by) {
    const f = p => pos(p.l, Math.max(0, p.c + (p.c === 0 && by(p.l) > 0 ? 0 : by(p.l))));
    return carets.map(k => ({ h: f(k.h), a: f(k.a), x: -1 }));
}
function duplicate(buf, carets) {
    const runs = _runs(_rows(carets));
    const sum = l => runs.reduce((n, [a, b]) => b < l || a <= l && l <= b ? n + b - a + 1 : n, 0);
    return change(buf, carets, runs.map(([a, b]) => ({ from: pos(a, 0), to: pos(a, 0), text: buf.lines.slice(a, b + 1).join("\n") + "\n" })),
        () => carets.map(k => { const d = sum(from(k).l); return { h: pos(k.h.l + d, k.h.c), a: pos(k.a.l + d, k.a.c), x: -1 }; }), "");
}
function moveRows(buf, carets, delta) {
    const runs = _runs(_rows(carets));
    if (!runs.length || delta < 0 && runs[0][0] === 0 || delta > 0 && runs[runs.length - 1][1] === buf.lines.length - 1) return carets;
    const edits = [];
    for (const [a, b] of runs) {
        const p = delta < 0 ? a - 1 : a, q = delta < 0 ? b : b + 1;
        const block = buf.lines.slice(a, b + 1), other = buf.lines[delta < 0 ? a - 1 : b + 1];
        edits.push({ from: pos(p, 0), to: pos(q, buf.lines[q].length), text: (delta < 0 ? block.concat(other) : [other].concat(block)).join("\n") });
    }
    for (let i = 1; i < edits.length; i++) if (edits[i].from.l <= edits[i - 1].to.l) return carets;
    return change(buf, carets, edits, () => carets.map(k => ({ h: pos(k.h.l + delta, k.h.c), a: pos(k.a.l + delta, k.a.c), x: -1 })), "");
}

function toggleMark(buf, l) {
    buf.marks = buf.marks.indexOf(l) >= 0 ? buf.marks.filter(m => m !== l) : buf.marks.concat(l).sort((a, b) => a - b);
}
function nextMark(buf, l, delta) {
    const m = buf.marks;
    if (!m.length) return -1;
    if (delta > 0) return m.find(x => x > l) ?? m[0];
    return m.slice().reverse().find(x => x < l) ?? m[m.length - 1];
}

function wide(code) {
    return code >= 0x1100 && (code <= 0x115f || code >= 0x2e80 && code <= 0xa4cf || code >= 0xac00 && code <= 0xd7a3
        || code >= 0xf900 && code <= 0xfaff || code >= 0xfe30 && code <= 0xfe6f || code >= 0xff00 && code <= 0xff60 || code >= 0xffe0 && code <= 0xffe6);
}
function _cells(line, i, x) {
    const code = line.charCodeAt(i);
    if (code === 9) return TAB - x % TAB;
    if (_joiner(code) || code === 0x200b) return 0;
    return wide(code) ? 2 : 1;
}
function seen(line, c) {
    let x = 0;
    for (let i = 0; i < c && i < line.length; i++) x += _cells(line, i, x);
    return x;
}
function unseen(line, x) {
    let at = 0, i = 0;
    while (i < line.length) {
        const n = nextCol(line, i);
        let w = 0;
        for (let j = i; j < n; j++) w += _cells(line, j, at + w);
        if (at + w / 2 > x) break;
        at += w;
        i = n;
    }
    return i;
}
function _usual(code) { return code >= 32 && code < 0x250 || code >= 0x370 && code < 0x530 || code >= 0x1e00 && code < 0x1f00; }
function runs(line, x1, x2) {
    const out = [];
    let x = 0, i = 0;
    while (i < line.length && x < x2) {
        const n = nextCol(line, i);
        let w = 0;
        for (let j = i; j < n; j++) w += _cells(line, j, x + w);
        if (x + w > x1 && line[i] !== "\t") {
            const plain = n === i + 1 && w === 1 && _usual(line.charCodeAt(i));
            const last = out[out.length - 1];
            if (plain && last && last.plain && last.end === x) { last.t += line[i]; last.end = x + 1; }
            else out.push({ x, t: line.slice(i, n), plain, end: x + w });
        }
        x += w;
        i = n;
    }
    return out;
}
function spans(buf, carets, l) {
    const out = [], line = buf.lines[l];
    for (const k of carets) {
        const f = from(k), t = to(k);
        if (empty(k) || l < f.l || l > t.l) continue;
        const x = l === f.l ? seen(line, f.c) : 0;
        out.push({ x, w: (l === t.l ? seen(line, t.c) : seen(line, line.length) + 1) - x });
    }
    return out;
}

if (typeof module !== "undefined")
    module.exports = { split, create, text, state, dirty, markSaved, markLost, caret, from, to, empty, clamp, tidy, main, textIn, change, undo, redo, nextCol, prevCol, move, all, wordAt, lineAt,
        column, addRow, insert, near, retype, newline, erase, copied, cut, indent, outdent, duplicate, moveRows, toggleMark, nextMark, seen, unseen, runs, spans };
