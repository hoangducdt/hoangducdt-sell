const MAX_UNDO = 5000;
const PAIRS = { "(": ")", "[": "]", "{": "}" };
const TYPING_GAP = 1000;
let TAB = 4;
function setTab(n) { TAB = n === 2 || n === 3 || n === 8 ? n : 4; return TAB; }

function split(text) {
    const t = String(text ?? "");
    if (t.indexOf("\r") < 0) return { lines: t.split("\n"), eol: "\n", mixed: false };
    if (t.indexOf("\n") < 0) return { lines: t.split("\r"), eol: "\r", mixed: false };
    const lines = t.split("\r\n");
    if (!lines.some(l => l.indexOf("\n") >= 0 || l.indexOf("\r") >= 0)) return { lines, eol: "\r\n", mixed: false };
    return { lines: t.split("\n"), eol: "\n", mixed: true };
}
function end(line) { return !line ? 0 : line.length - (line.charCodeAt(line.length - 1) === 13 ? 1 : 0); }
function setEol(buf, eol) {
    if (buf.mixed) { buf.lines = buf.lines.join("\n").split(/\r\n|\n|\r/); buf.undo = []; buf.redo = []; buf.marks = []; buf.folds = []; buf.tints = []; buf.fresh = []; buf.stale = []; buf.mixed = false; }
    buf.eol = eol;
    markLost(buf);
}
function create(text) {
    const s = split(text);
    return { lines: s.lines, eol: s.eol, mixed: s.mixed, folds: [], undo: [], redo: [], base: 0, saved: 0, next: 1, marks: [], tints: [], fresh: [], stale: [], typedAt: 0 };
}
function text(buf) { return buf.lines.join(buf.eol); }
function state(buf) { return buf.undo.length ? buf.undo[buf.undo.length - 1].id : buf.base; }
function dirty(buf) { return state(buf) !== buf.saved; }
function markSaved(buf) { buf.saved = state(buf); buf.typedAt = 0; }
function pause(buf) { buf.typedAt = 0; }
function markLost(buf) { buf.saved = -1; }

function pos(l, c) { return { l, c }; }
function cmp(p, q) { return p.l - q.l || p.c - q.c; }
function caret(l, c) { return { h: pos(l, c), a: pos(l, c), x: -1 }; }
function from(k) { return cmp(k.a, k.h) <= 0 ? k.a : k.h; }
function to(k) { return cmp(k.a, k.h) <= 0 ? k.h : k.a; }
function empty(k) { return cmp(k.a, k.h) === 0; }

function _high(line, c) { const n = line.charCodeAt(c); return n >= 0xd800 && n < 0xdc00; }
function _low(line, c) { const n = line.charCodeAt(c); return n >= 0xdc00 && n < 0xe000; }
function clampPos(buf, p) {
    const l = Math.max(0, Math.min(buf.lines.length - 1, Math.floor(p.l) || 0));
    const line = buf.lines[l], c = Math.max(0, Math.min(end(line), Math.floor(p.c) || 0));
    return pos(l, _low(line, c) && _high(line, c - 1) ? c - 1 : c);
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
    buf.low = Math.min(buf.low ?? Infinity, edits[0].from.l);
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
    if (buf.folds.length) buf.folds = _shiftFolds(buf.folds, edits, back);
    if (buf.tints.length) buf.tints = _shiftTints(buf.tints, edits, back);
    if (buf.stale.length) buf.stale = _shiftMarks(buf.stale, edits, back);
    buf.fresh = _joinRows(buf.fresh.length ? _shiftMarks(buf.fresh, edits, back) : [], _spread(back));
    if (grown === 0) for (let i = 0; i < out.length; i++) buf.lines[first + i] = out[i];
    else buf.lines = buf.lines.slice(0, first).concat(out, buf.lines.slice(last + 1));
    return back;
}
function _shiftMarks(marks, edits, back) {
    const out = [];
    let i = 0, shift = 0;
    for (const m of marks) {
        let to = -1;
        for (; i < edits.length; i++) {
            const e = edits[i];
            if (e.from.l > m || e.from.l === m && e.from.c > 0) break;
            if (e.to.l > m || e.to.l === m && e.from.l < m && e.to.c > 0) { to = back[i].from.l; break; }
            shift = back[i].to.l - e.to.l;
        }
        if (to < 0) to = m + shift;
        if (!out.length || out[out.length - 1] < to) out.push(to);
    }
    return out;
}
function _shiftTints(tints, edits, back) {
    const out = [];
    let i = 0;
    const put = (p, j) => {
        if (j < 0) return p;
        const e = edits[j].to, z = back[j].to;
        return e.l === p.l ? pos(z.l, z.c + p.c - e.c) : pos(p.l + z.l - e.l, p.c);
    };
    for (const t of tints) {
        while (i < edits.length && cmp(edits[i].to, t.a) <= 0) i++;
        if (i < edits.length && cmp(edits[i].from, t.b) < 0) continue;
        out.push({ a: put(t.a, i - 1), b: put(t.b, i - 1), n: t.n });
    }
    return out;
}
function _joinRows(list, more) {
    if (!more.length) return list;
    const out = [];
    let i = 0, j = 0;
    while (i < list.length || j < more.length) {
        const v = j >= more.length || i < list.length && list[i] <= more[j] ? list[i++] : more[j++];
        if (!out.length || out[out.length - 1] !== v) out.push(v);
    }
    return out;
}
function has(list, l) {
    let a = 0, b = list.length - 1;
    while (a <= b) { const m = (a + b) >> 1; if (list[m] === l) return true; if (list[m] < l) a = m + 1; else b = m - 1; }
    return false;
}
function _spread(back) { const out = []; for (const e of back) for (let l = e.from.l; l <= e.to.l; l++) if (out[out.length - 1] !== l) out.push(l); return out; }
function keepNews(buf) { buf.stale = _joinRows(buf.stale, buf.fresh); buf.fresh = []; }
function news(buf) { return _joinRows(buf.stale, buf.fresh); }
function clearNews(buf) { buf.stale = []; buf.fresh = []; }

function _shiftFolds(folds, edits, back) {
    return folds.filter(f => !edits.some(e => e.to.l > f.a && e.from.l <= f.b)).map(f => {
        let shift = 0;
        for (let i = 0; i < edits.length && edits[i].to.l <= f.a; i++) shift = back[i].to.l - edits[i].to.l;
        return { a: f.a + shift, b: f.b + shift };
    });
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
    if (!dirty(buf)) buf.fresh = [];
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
    if (!dirty(buf)) buf.fresh = [];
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
function _class(ch) { return /\s/.test(ch) ? 0 : /[!-/:-@[-^`{-~]/.test(ch) ? 1 : 2; }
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
        if (p.c >= end(line)) return p.l + 1 < buf.lines.length ? pos(p.l + 1, 0) : p;
        return pos(p.l, how === "right" ? nextCol(line, p.c) : wordRight(line, p.c));
    }
    if (p.c === 0) return p.l > 0 ? pos(p.l - 1, end(buf.lines[p.l - 1])) : p;
    return pos(p.l, how === "left" ? prevCol(line, p.c) : wordLeft(line, p.c));
}
function _smartHome(line, c) {
    const lead = /^\s*/.exec(line)[0].length;
    return c === lead ? 0 : lead;
}
function move(buf, carets, how, extend, page, wrap) {
    const rows = page || 1, last = buf.lines.length - 1;
    const by = how === "up" ? -1 : how === "down" ? 1 : how === "pageUp" ? -rows : how === "pageDown" ? rows : 0;
    return tidy(carets.map(k => {
        let h = k.h, x = -1;
        if (!extend && !empty(k) && (how === "left" || how === "right")) h = how === "left" ? from(k) : to(k);
        else if (by) {
            const line = buf.lines[h.l], at = rowOf(line, h.c, wrap), here = breaks(line, wrap)[at];
            x = k.x >= 0 ? k.x : seen(line, h.c) - here.x;
            const w = walk(buf, { l: h.l, n: at }, by, wrap);
            if (w.left) h = by < 0 ? pos(0, 0) : pos(last, end(buf.lines[last]));
            else {
                const to2 = buf.lines[w.l], list = breaks(to2, wrap), row = list[w.n], next = list[w.n + 1];
                h = pos(w.l, Math.min(unseen(to2, row.x + x), next ? prevCol(to2, next.c) : end(to2)));
            }
        } else if (how === "home") {
            const row = breaks(buf.lines[h.l], wrap)[rowOf(buf.lines[h.l], h.c, wrap)];
            h = pos(h.l, row.c && h.c !== row.c ? row.c : _smartHome(buf.lines[h.l], h.c));
        } else if (how === "end") h = pos(h.l, end(buf.lines[h.l]));
        else if (how === "top") h = pos(0, 0);
        else if (how === "bottom") h = pos(last, end(buf.lines[last]));
        else h = step(buf, h, how);
        return { h, a: extend ? k.a : h, x };
    }));
}

const LONG = [];
function breaks(line, wrap) {
    if (!wrap || line.length * 2 <= wrap && line.indexOf("\t") < 0) return [{ c: 0, x: 0 }];
    if (line.length > 2000) {
        const hit = LONG.find(e => e.wrap === wrap && e.line === line);
        if (hit) return hit.list;
    }
    const out = [{ c: 0, x: 0 }];
    let x = 0, i = 0, gapC = -1, gapX = 0;
    while (i < line.length) {
        const n = nextCol(line, i);
        let w = 0;
        for (let j = i; j < n; j++) w += _cells(line, j, x + w);
        const row = out[out.length - 1];
        if (x + w - row.x > wrap && i > row.c) {
            const soft = gapC > row.c && line[i] !== " ";
            out.push(soft ? { c: gapC, x: gapX } : { c: i, x });
            gapC = -1;
        }
        x += w;
        if (line[i] === " " || line[i] === "\t" || line[i] === "-") { gapC = n; gapX = x; }
        i = n;
    }
    if (line.length > 2000) { LONG.unshift({ wrap, line, list: out }); LONG.length = Math.min(LONG.length, 8); }
    return out;
}
function rowOf(line, c, wrap) {
    const list = breaks(line, wrap);
    let n = list.length - 1;
    while (n > 0 && list[n].c > c) n--;
    return n;
}
function _foldAt(buf, l) {
    const list = buf.folds;
    let a = 0, b = list.length - 1, best = -1;
    while (a <= b) {
        const m = (a + b) >> 1;
        if (list[m].a <= l) { best = m; a = m + 1; } else b = m - 1;
    }
    return best >= 0 && l <= list[best].b ? list[best] : null;
}
function foldOn(buf, l) { const f = _foldAt(buf, l); return f && f.a === l ? f : null; }
function foldOver(buf, l) { const f = _foldAt(buf, l); return f && l > f.a ? f : null; }
function walk(buf, at, delta, wrap) {
    let l = at.l, n = at.n, left = Math.abs(delta);
    const down = delta > 0, last = buf.lines.length - 1;
    if (!wrap && !buf.folds.length) {
        const to = Math.max(0, Math.min(last, l + delta));
        return { l: to, n: 0, left: Math.abs(l + delta - to) };
    }
    while (left > 0) {
        if (down) {
            if (n + 1 < breaks(buf.lines[l], wrap).length) n++;
            else {
                const f = _foldAt(buf, l), next = f ? f.b + 1 : l + 1;
                if (next > last) break;
                l = next; n = 0;
            }
        } else if (n > 0) n--;
        else {
            if (l === 0) break;
            const f = foldOver(buf, l - 1);
            l = f ? f.a : l - 1;
            n = breaks(buf.lines[l], wrap).length - 1;
        }
        left--;
    }
    return { l, n, left };
}
function layout(buf, at, count, wrap) {
    const out = [];
    let l = Math.max(0, Math.min(buf.lines.length - 1, at.l)), n = at.n;
    while (out.length < count && l < buf.lines.length) {
        const line = buf.lines[l], list = breaks(line, wrap);
        for (n = Math.min(n, list.length - 1); n < list.length && out.length < count; n++)
            out.push({ l, n, c: list[n].c, x: list[n].x, e: n + 1 < list.length ? list[n + 1].c : line.length, more: n + 1 < list.length });
        const f = foldOn(buf, l);
        l = f ? f.b + 1 : l + 1;
        n = 0;
    }
    return out;
}
function indentOf(line) { if (!line) return -1; if (line.charCodeAt(0) > 32) return 0; const m = /^[ \t]*/.exec(line)[0]; return m.length === end(line) ? -1 : seen(line, m.length); }
function foldEnd(buf, l) {
    const own = indentOf(buf.lines[l]);
    if (own < 0) return -1;
    let last = -1;
    for (let i = l + 1; i < buf.lines.length; i++) {
        const d = indentOf(buf.lines[i]);
        if (d < 0) continue;
        if (d > own) { last = i; continue; }
        if (last > 0 && d === own && /^\s*(?:[}\])]|end\b|<\/)/.test(buf.lines[i])) last = i;
        break;
    }
    return last;
}
function canFold(buf, l) {
    const own = indentOf(buf.lines[l]);
    if (own < 0) return false;
    for (let i = l + 1; i < buf.lines.length && i < l + 50; i++) {
        const d = indentOf(buf.lines[i]);
        if (d >= 0) return d > own;
    }
    return false;
}
function toggleFold(buf, l) {
    if (unfoldAt(buf, l)) return;
    if (foldOn(buf, l)) { buf.folds = buf.folds.filter(f => f.a !== l); return; }
    const b = canFold(buf, l) ? foldEnd(buf, l) : -1;
    if (b < 0) return;
    buf.folds = buf.folds.filter(f => f.a < l || f.a > b).concat({ a: l, b }).sort((p, q) => p.a - q.a);
}
function foldAll(buf) {
    const out = [];
    let from = -1, own = -1;
    for (let l = 0; l < buf.lines.length; l++) {
        const d = indentOf(buf.lines[l]);
        if (d < 0) continue;
        if (own >= 0 && d > own) {
            const b = l - from < 50 ? foldEnd(buf, from) : -1;
            if (b > 0) { out.push({ a: from, b }); l = b; own = -1; continue; }
        }
        from = l; own = d;
    }
    buf.folds = out;
}
function unfoldAt(buf, l) {
    if (!foldOver(buf, l)) return false;
    buf.folds = buf.folds.filter(f => !(l > f.a && l <= f.b));
    return true;
}
function all(buf) { const l = buf.lines.length - 1; return [{ a: pos(0, 0), h: pos(l, end(buf.lines[l])), x: -1 }]; }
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
    if (!carets.every(empty)) return change(buf, carets, _sorted(carets).map(k => ({ from: from(k), to: to(k), text: "" })), null, "");
    return dropRows(buf, carets);
}
function indent(buf, carets, spaces) {
    if (carets.every(k => from(k).l === to(k).l)) {
        if (!spaces) return insert(buf, carets, "\t", "type");
        const list = _sorted(carets);
        return change(buf, carets, list.map(k => ({ from: from(k), to: to(k), text: " ".repeat(TAB - seen(buf.lines[from(k).l], from(k).c) % TAB) })), null, "type");
    }
    const unit = spaces ? " ".repeat(TAB) : "\t";
    const rows = _rows(carets).filter(l => buf.lines[l].length);
    return change(buf, carets, rows.map(l => ({ from: pos(l, 0), to: pos(l, 0), text: unit })), () => _shifted(carets, l => has(rows, l) ? unit.length : 0), "");
}
function outdent(buf, carets) {
    const cutBy = {};
    for (const l of _rows(carets)) {
        const m = new RegExp("^(\t| {1," + TAB + "})").exec(buf.lines[l]);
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

function rewrite(buf, carets, fn) {
    const none = carets.every(empty);
    const runs2 = none ? [[0, buf.lines.length - 1]] : _runs(_rows(carets));
    const edits = [];
    for (const [a, b] of runs2) {
        const spare = none && b > a && buf.lines[b] === "" ? 1 : 0;
        const old = buf.lines.slice(a, b + 1 - spare), next = fn(old);
        if (next.length === old.length && next.every((x, i) => x === old[i])) continue;
        const z = b - spare;
        if (next.length) edits.push({ from: pos(a, 0), to: pos(z, buf.lines[z].length), text: next.join("\n") });
        else edits.push(z + 1 < buf.lines.length ? { from: pos(a, 0), to: pos(z + 1, 0), text: "" } : { from: pos(a, 0), to: pos(z, buf.lines[z].length), text: "" });
    }
    if (!edits.length) return null;
    return change(buf, carets, edits, back => none ? [carets[carets.length - 1]] : back.map(e => ({ a: e.from, h: e.to, x: -1 })), "");
}
function replaceEach(buf, carets, fn, word) {
    const list = _sorted(carets).map(k => empty(k) && word ? wordAt(buf, k.h) : k);
    const edits = list.map((k, i) => ({ from: from(k), to: to(k), text: String(fn(textIn(buf, from(k), to(k)), i)) }));
    for (let i = 1; i < edits.length; i++) if (cmp(edits[i].from, edits[i - 1].to) < 0) return null;
    if (!edits.some(e => e.text !== textIn(buf, e.from, e.to))) return null;
    return change(buf, carets, edits, back => back.map(e => ({ a: e.from, h: e.to, x: -1 })), "");
}
function dropRows(buf, carets) {
    const n = buf.lines.length;
    return change(buf, carets, _runs(_rows(carets)).map(([a, b]) => b + 1 < n ? { from: pos(a, 0), to: pos(b + 1, 0), text: "" }
        : { from: a > 0 ? pos(a - 1, buf.lines[a - 1].length) : pos(0, 0), to: pos(b, buf.lines[b].length), text: "" }), null, "");
}
function rowsOf(carets) { return _rows(carets); }
function dropMarked(buf, carets, others) {
    const rows = others ? buf.lines.map((x, l) => l).filter(l => !has(buf.marks, l)) : buf.marks;
    if (!rows.length || others && !buf.marks.length) return null;
    const n = buf.lines.length, runs = _runs(rows);
    return change(buf, carets, runs.map(([a, b], i) => b + 1 < n ? { from: pos(a, 0), to: pos(b + 1, 0), text: "" }
        : { from: a > 0 && !(i > 0 && runs[i - 1][1] === a - 1) ? pos(a - 1, buf.lines[a - 1].length) : pos(a, 0), to: pos(b, buf.lines[b].length), text: "" }), () => [caret(main(carets).h.l, 0)], "");
}
function markedText(buf) { return buf.marks.map(l => buf.lines[l] + "\n").join(""); }
function fillMarked(buf, carets, t) {
    const body = t.replace(/\r\n?/g, "\n").replace(/\n$/, "");
    if (!buf.marks.length) return null;
    return change(buf, carets, buf.marks.map(l => ({ from: pos(l, 0), to: pos(l, buf.lines[l].length), text: body })), () => [main(carets)], "");
}
function flipMarks(buf) { const was = buf.marks; buf.marks = buf.lines.map((x, l) => l).filter(l => !has(was, l)); }
function blankRow(buf, carets, below) {
    const rows = _rows(carets.map(k => caret(k.h.l, 0)));
    return change(buf, carets, rows.map(l => { const p = below ? pos(l, end(buf.lines[l])) : pos(l, 0); return { from: p, to: p, text: "\n" }; }), back => back.map(e => caret(below ? e.to.l : e.from.l, 0)), "");
}
function hide(buf, carets) {
    let list = buf.folds;
    for (const [a, b] of _runs(_rows(carets))) {
        const at = Math.max(0, a - 1), over = list.filter(f => f.a <= b + 0 && f.b >= at);
        const low = over.reduce((n, f) => Math.min(n, f.a), at), high = over.reduce((n, f) => Math.max(n, f.b), b);
        if (high > low) list = list.filter(f => over.indexOf(f) < 0).concat({ a: low, b: high });
    }
    buf.folds = list.sort((p, q) => p.a - q.a);
}
function _levels(buf) {
    const out = [], open = [];
    let was = -1, d0 = 0;
    for (let l = 0; l < buf.lines.length; l++) {
        const d = indentOf(buf.lines[l]);
        if (d < 0) continue;
        if (was >= 0 && d > d0) { while (open.length && open[open.length - 1] >= d0) open.pop(); open.push(d0); out.push({ l: was, n: open.length }); }
        was = l; d0 = d;
    }
    return out;
}
function foldLevel(buf, n) {
    const out = [];
    for (const x of _levels(buf)) if (x.n === n && (!out.length || x.l > out[out.length - 1].b)) { const b = foldEnd(buf, x.l); if (b > x.l) out.push({ a: x.l, b }); }
    buf.folds = out;
}
function unfoldLevel(buf, n) { const at = _levels(buf).filter(x => x.n === n).map(x => x.l); buf.folds = buf.folds.filter(f => !has(at, f.a)); }
function enclosing(buf, p) {
    const depth = { ")": 0, "]": 0, "}": 0 };
    let left = 200000;
    for (let l = p.l, i = p.c - 1; l >= 0 && left > 0; l--, i = l >= 0 ? buf.lines[l].length - 1 : 0) {
        for (; i >= 0; i--, left--) {
            const ch = buf.lines[l][i];
            if (depth[ch] !== undefined) depth[ch]++;
            else if (PAIRS[ch] && --depth[PAIRS[ch]] < 0) return bracket(buf, pos(l, i));
        }
    }
    return [];
}
function tint(buf, ranges, n) {
    const list = ranges.filter(r => r.a.l === r.b.l && r.b.c > r.a.c).map(r => ({ a: r.a, b: r.b, n })).sort((p, q) => cmp(p.a, q.a));
    const out = [];
    let i = 0;
    for (const t of buf.tints) {
        while (i < list.length && cmp(list[i].b, t.a) <= 0) i++;
        if (i >= list.length || cmp(list[i].a, t.b) >= 0) out.push(t);
    }
    buf.tints = out.concat(list).sort((p, q) => cmp(p.a, q.a));
}
function untint(buf, n) { buf.tints = n ? buf.tints.filter(t => t.n !== n) : []; }
function tintsOn(buf, l) {
    const list = buf.tints, out = [];
    let a = 0, b = list.length;
    while (a < b) { const m = (a + b) >> 1; if (list[m].a.l < l) a = m + 1; else b = m; }
    for (; a < list.length && list[a].a.l === l; a++) out.push(list[a]);
    return out;
}
function nextTint(buf, p, n, delta) {
    const list = buf.tints.filter(t => t.n === n);
    if (!list.length) return null;
    return delta > 0 ? list.find(t => cmp(t.a, p) > 0) || list[0] : list.slice().reverse().find(t => cmp(t.a, p) < 0) || list[list.length - 1];
}
function tintText(buf, n) { return buf.tints.filter(t => !n || t.n === n).map(t => textIn(buf, t.a, t.b)).join("\n"); }
function bracket(buf, p) {
    for (const c of [p.c, p.c - 1]) {
        const ch = (buf.lines[p.l] || "")[c];
        if (!ch) continue;
        const close = PAIRS[ch], open = close ? "" : Object.keys(PAIRS).find(o => PAIRS[o] === ch);
        if (!close && !open) continue;
        const want = close || open, d = close ? 1 : -1;
        let depth = 0, seen2 = 0;
        for (let l = p.l, i = c; l >= 0 && l < buf.lines.length && seen2 < 200000; l += d, i = d > 0 ? 0 : (buf.lines[l] || "").length - 1) {
            const line = buf.lines[l];
            for (; i >= 0 && i < line.length; i += d, seen2++) {
                if (line[i] === ch) depth++;
                else if (line[i] === want && --depth === 0) return [pos(p.l, c), pos(l, i)];
            }
        }
    }
    return [];
}

function toggleMark(buf, l) {
    buf.marks = buf.marks.indexOf(l) >= 0 ? buf.marks.filter(m => m !== l) : buf.marks.concat(l).sort((a, b) => a - b);
}
function nextMark(buf, l, delta, list) {
    const m = list || buf.marks;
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
    if (code === 13) return 0;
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
    const z = end(line);
    let at = 0, i = 0;
    while (i < z) {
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
function runs(line, x1, x2, hint, hidden) {
    const out = [];
    let x = hint ? hint.x : 0, i = hint ? hint.c : 0;
    while (i < line.length && x < x2) {
        const n = nextCol(line, i), code = line.charCodeAt(i);
        let w = 0;
        for (let j = i; j < n; j++) w += _cells(line, j, x + w);
        if (x + w > x1 && code !== 9 && code !== 13) {
            const plain = n === i + 1 && w === 1 && _usual(code);
            const last = out[out.length - 1];
            if (plain && last && last.plain && last.end === x) { last.t += line[i]; last.end = x + 1; }
            else if (code !== 32) out.push({ x, c: i, t: line.slice(i, n), plain, end: x + w });
        }
        if (hidden && x + w > x1 && (code === 9 || code === 32 || code === 0xa0 || code === 0x200b)) out.push({ x, c: -1, t: code === 9 ? "→" : code === 32 ? "·" : "¤", plain: false, end: x + w, faint: true });
        x += w;
        i = n;
    }
    if (hidden) {
        const texts = out.filter(o => !o.faint), marks = out.filter(o => o.faint);
        return _joined(texts).concat(marks);
    }
    return out;
}
function _joined(list) {
    const out = [];
    for (const o of list) {
        const last = out[out.length - 1];
        if (o.plain && last && last.plain && last.end === o.x) { last.t += o.t; last.end = o.end; }
        else out.push(o);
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
    module.exports = { setTab, has, news, keepNews, clearNews, dropMarked, markedText, fillMarked, flipMarks, blankRow, hide, foldLevel, unfoldLevel, enclosing, tint, untint, tintsOn, nextTint, tintText, split, end, setEol, breaks, rowOf, walk, layout, foldOver, foldOn, foldEnd, canFold, toggleFold, foldAll, unfoldAt, rewrite, replaceEach, dropRows, rowsOf, bracket, indentOf, create, text, state, dirty, markSaved, markLost, pause, caret, from, to, empty, clamp, tidy, main, textIn, change, undo, redo, nextCol, prevCol, move, all, wordAt, lineAt,
        column, addRow, insert, near, retype, newline, erase, copied, cut, indent, outdent, duplicate, moveRows, toggleMark, nextMark, seen, unseen, runs, spans };
