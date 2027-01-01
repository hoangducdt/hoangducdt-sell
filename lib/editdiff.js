const LIMIT = 1200;

function _middle(a, b, limit) {
    const n = a.length, m = b.length, max = Math.min(n + m, limit || LIMIT), zero = max + 1;
    const v = new Int32Array(2 * max + 3);
    const trace = [];
    for (let d = 0; d <= max; d++) {
        trace.push(v.slice(zero - d - 1, zero + d + 2));
        for (let k = -d; k <= d; k += 2) {
            let x = k === -d || k !== d && v[zero + k - 1] < v[zero + k + 1] ? v[zero + k + 1] : v[zero + k - 1] + 1;
            while (x < n && x - k < m && x - k >= 0 && a[x] === b[x - k]) x++;
            v[zero + k] = x;
            if (x >= n && x - k >= m) return _back(trace, n, m);
        }
    }
    return null;
}

function _back(trace, n, m) {
    const same = [];
    let x = n, y = m;
    for (let d = trace.length - 1; d >= 0 && (x > 0 || y > 0); d--) {
        const v = trace[d], k = x - y, at = i => v[i + d + 1];
        const fromK = k === -d || k !== d && at(k - 1) < at(k + 1) ? k + 1 : k - 1;
        const fromX = d === 0 ? 0 : at(fromK), fromY = d === 0 ? 0 : fromX - fromK;
        while (x > fromX && y > fromY) { x--; y--; same.push([x, y]); }
        x = fromX;
        y = fromY;
    }
    return same.reverse();
}

function _lis(pairs) {
    if (!pairs.length) return [];
    const tails = [], prev = new Int32Array(pairs.length).fill(-1);
    for (let i = 0; i < pairs.length; i++) {
        const y = pairs[i][1];
        let lo = 0, hi = tails.length;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (pairs[tails[mid]][1] < y) lo = mid + 1;
            else hi = mid;
        }
        if (lo > 0) prev[i] = tails[lo - 1];
        tails[lo] = i;
    }
    const out = [];
    for (let k = tails[tails.length - 1]; k >= 0; k = prev[k]) out.push(pairs[k]);
    return out.reverse();
}

function _anchors(x, y) {
    const ca = new Map(), cb = new Map();
    for (let i = 0; i < x.length; i++) ca.set(x[i], ca.has(x[i]) ? -1 : i);
    for (let j = 0; j < y.length; j++) cb.set(y[j], cb.has(y[j]) ? -1 : j);
    const pairs = [];
    for (const [line, i] of ca) {
        if (i < 0) continue;
        const j = cb.get(line);
        if (j !== undefined && j >= 0) pairs.push([i, j]);
    }
    pairs.sort((p, q) => p[0] - q[0]);
    return _lis(pairs);
}

function _align(x, y, depth) {
    if (!x.length || !y.length) return [];
    const direct = _middle(x, y, LIMIT);
    if (direct) return direct;
    const anc = _anchors(x, y);
    if (!anc.length || depth > 8) return [];
    const out = [];
    let ai = 0, bi = 0;
    for (const [ax, ay] of anc) {
        if (ax > ai && ay > bi) {
            for (const [s, t] of _align(x.slice(ai, ax), y.slice(bi, ay), depth + 1)) {
                out.push([ai + s, bi + t]);
            }
        }
        out.push([ax, ay]);
        ai = ax + 1;
        bi = ay + 1;
    }
    if (ai < x.length && bi < y.length) {
        for (const [s, t] of _align(x.slice(ai), y.slice(bi), depth + 1)) {
            out.push([ai + s, bi + t]);
        }
    }
    return out;
}

function compileFilter(pattern) {
    const s = String(pattern || "");
    if (!s) return { re: null, error: "" };
    try {
        return { re: new RegExp(s, "g"), error: "" };
    } catch (e) {
        return { re: null, error: String(e && e.message || e) };
    }
}

function normalizeLine(line, opts, re) {
    let s = String(line || "");
    if (re) s = s.replace(re, "");
    if (opts && opts.ignoreSpace) s = s.replace(/\s+/g, " ").trim();
    return s;
}

function addSyncPoint3(points, lineL, lineM, lineR) {
    const at = [lineL, lineM, lineR].map(v => Math.max(0, Math.floor(Number(v) || 0)));
    const before = p => p.every((v, i) => v < at[i]), after = p => p.every((v, i) => v > at[i]);
    return (Array.isArray(points) ? points : [])
        .filter(p => Array.isArray(p) && p.length === 3 && (before(p) || after(p)))
        .concat([at])
        .sort((x, y) => x[0] - y[0])
        .map(p => p.slice());
}
function splitSync3(points) {
    const list = Array.isArray(points) ? points : [];
    return { left: list.map(p => [p[0], p[1]]), right: list.map(p => [p[1], p[2]]) };
}
function addSyncPoint(points, lineA, lineB) {
    const la = Math.max(0, Math.floor(Number(lineA) || 0));
    const lb = Math.max(0, Math.floor(Number(lineB) || 0));
    const merged = (Array.isArray(points) ? points : [])
        .filter(p => Array.isArray(p) && p.length === 2 && p[0] !== la && p[1] !== lb)
        .concat([[la, lb]])
        .sort((x, y) => x[0] - y[0]);
    const out = [];
    for (const p of merged) {
        if (!out.length || (p[0] > out[out.length - 1][0] && p[1] > out[out.length - 1][1])) out.push([p[0], p[1]]);
    }
    return out;
}

function _hunksRaw(a, b) {
    let p = 0, q = 0;
    while (p < a.length && p < b.length && a[p] === b[p]) p++;
    while (q < a.length - p && q < b.length - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
    const x = a.slice(p, a.length - q), y = b.slice(p, b.length - q);
    if (!x.length && !y.length) return [];
    const same = !x.length || !y.length ? [] : _align(x, y, 0);
    const out = [];
    let i = 0, j = 0;
    for (const [s, t] of same.concat([[x.length, y.length]])) {
        if (s > i || t > j) out.push({ a: p + i, an: s - i, b: p + j, bn: t - j });
        i = s + 1;
        j = t + 1;
    }
    return out;
}

function _hunksFiltered(a, b, opts, re) {
    const ignoreBlank = !!(opts && opts.ignoreBlank);
    const idxA = [], normA = [], idxB = [], normB = [];
    for (let i = 0; i < a.length; i++) {
        const n = normalizeLine(a[i], opts, re);
        if (ignoreBlank && n.trim() === "") continue;
        idxA.push(i);
        normA.push(n);
    }
    for (let j = 0; j < b.length; j++) {
        const n = normalizeLine(b[j], opts, re);
        if (ignoreBlank && n.trim() === "") continue;
        idxB.push(j);
        normB.push(n);
    }
    const same = normA.length && normB.length ? _align(normA, normB, 0) : [];
    const mapped = same.map(pair => [idxA[pair[0]], idxB[pair[1]]]);
    mapped.push([a.length, b.length]);
    const out = [];
    let i = 0, j = 0;
    const isBlank = line => normalizeLine(line, opts, re).trim() === "";
    for (const [ra, rb] of mapped) {
        let sa = i, ea = ra, sb = j, eb = rb;
        if (ignoreBlank) {
            while (sa < ea && isBlank(a[sa])) sa++;
            while (ea > sa && isBlank(a[ea - 1])) ea--;
            while (sb < eb && isBlank(b[sb])) sb++;
            while (eb > sb && isBlank(b[eb - 1])) eb--;
        }
        if (ea > sa || eb > sb) out.push({ a: sa, an: ea - sa, b: sb, bn: eb - sb });
        i = ra + 1;
        j = rb + 1;
    }
    return out;
}

function _hunksSegment(a, b, opts, re) {
    const hasFilter = !!(opts && (opts.ignoreSpace || opts.ignoreBlank || re));
    return hasFilter ? _hunksFiltered(a, b, opts, re) : _hunksRaw(a, b);
}

function hunks(a, b, opts) {
    if (!opts) return _hunksRaw(a, b);
    const re = compileFilter(opts.ignorePattern).re;
    const rawPts = Array.isArray(opts.syncPoints) ? opts.syncPoints : [];
    const pts = [];
    for (const p of rawPts) {
        if (!Array.isArray(p) || p.length !== 2) continue;
        const la = p[0], lb = p[1];
        if (la < 0 || lb < 0 || la >= a.length || lb >= b.length) continue;
        if (!pts.length || (la > pts[pts.length - 1][0] && lb > pts[pts.length - 1][1])) pts.push([la, lb]);
    }
    if (!pts.length) return _hunksSegment(a, b, opts, re);
    const out = [];
    let pa = 0, pb = 0;
    for (const [la, lb] of pts) {
        const sub = _hunksSegment(a.slice(pa, la), b.slice(pb, lb), opts, re);
        for (const h of sub) out.push({ a: pa + h.a, an: h.an, b: pb + h.b, bn: h.bn });
        const na = normalizeLine(a[la], opts, re), nb = normalizeLine(b[lb], opts, re);
        if (na !== nb && !(opts.ignoreBlank && na.trim() === "" && nb.trim() === "")) {
            out.push({ a: la, an: 1, b: lb, bn: 1 });
        }
        pa = la + 1;
        pb = lb + 1;
    }
    const tail = _hunksSegment(a.slice(pa), b.slice(pb), opts, re);
    for (const h of tail) out.push({ a: pa + h.a, an: h.an, b: pb + h.b, bn: h.bn });
    return out;
}

function kindAt3(hunksL, hunksR, l) {
    const kl = kindAt(hunksL || [], "b", l);
    const kr = kindAt(hunksR || [], "a", l);
    if (kl && kr) return "conflict";
    return kl || kr;
}

function _patchLines(lines) {
    const l = Array.isArray(lines) ? lines.slice() : [];
    if (!l.length || l[l.length - 1] === "") return l.slice(0, -1);
    l[l.length - 1] += "\n\\ No newline at end of file";
    return l;
}

function unifiedPatch(linesA, linesB, nameA, nameB, contextLines) {
    const a = _patchLines(linesA), b = _patchLines(linesB);
    const hs = hunks(a, b);
    if (!hs.length) return "";
    const ctx = typeof contextLines === "number" && contextLines >= 0 ? Math.floor(contextLines) : 3;
    const groups = [];
    for (const h of hs) {
        const last = groups[groups.length - 1];
        if (last && h.a <= last[last.length - 1].a + last[last.length - 1].an + 2 * ctx) last.push(h);
        else groups.push([h]);
    }
    const out = ["--- a/" + (nameA || "left"), "+++ b/" + (nameB || "right")];
    for (const g of groups) {
        const first = g[0], last = g[g.length - 1];
        const a0 = Math.max(0, first.a - ctx), a1 = Math.min(a.length, last.a + last.an + ctx);
        const b0 = Math.max(0, first.b - ctx), b1 = Math.min(b.length, last.b + last.bn + ctx);
        const aCount = a1 - a0, bCount = b1 - b0;
        const aStart = aCount === 0 ? a0 : a0 + 1;
        const bStart = bCount === 0 ? b0 : b0 + 1;
        out.push("@@ -" + aStart + "," + aCount + " +" + bStart + "," + bCount + " @@");
        let ai = a0;
        for (const h of g) {
            while (ai < h.a) out.push(" " + a[ai++]);
            for (let k = 0; k < h.an; k++) out.push("-" + a[h.a + k]);
            for (let k = 0; k < h.bn; k++) out.push("+" + b[h.b + k]);
            ai = h.a + h.an;
        }
        while (ai < a1) out.push(" " + a[ai++]);
    }
    return out.join("\n") + "\n";
}

function kindAt(list, side, l) {
    for (const h of list) {
        const at = h[side], n = h[side + "n"];
        if (l < at) return "";
        if (l < at + n) return h.an && h.bn ? "changed" : "only";
    }
    return "";
}

function hunkAt(list, side, l) {
    if (!Array.isArray(list) || !list.length) return null;
    for (const h of list) {
        const at = h[side], n = h[side + "n"];
        if (n === 0 && l === at) return h;
        if (l >= at && l < at + n) return h;
    }
    return null;
}

function twin(list, side, l) {
    let shift = 0;
    const other = side === "a" ? "b" : "a";
    for (const h of list) {
        if (l < h[side]) break;
        if (l < h[side] + h[side + "n"]) return h[other] + Math.min(l - h[side], Math.max(0, h[other + "n"] - 1));
        shift = h[other] + h[other + "n"] - h[side] - h[side + "n"];
    }
    return Math.max(0, l + shift);
}

function near(list, side, l, delta) {
    if (!list.length) return null;
    return (delta > 0 ? list.find(h => h[side] > l) : list.slice().reverse().find(h => h[side] < l)) || (delta > 0 ? list[0] : list[list.length - 1]);
}

function applyHunk(linesA, linesB, hunk, dir) {
    if (!hunk) return dir === "a->b" ? linesB.slice() : linesA.slice();
    if (dir === "a->b") {
        const out = linesB.slice();
        out.splice(hunk.b, hunk.bn, ...linesA.slice(hunk.a, hunk.a + hunk.an));
        return out;
    }
    const out = linesA.slice();
    out.splice(hunk.a, hunk.an, ...linesB.slice(hunk.b, hunk.b + hunk.bn));
    return out;
}

function _tokens(s) {
    return String(s || "").match(/\s+|[0-9A-Za-z_\u00c0-\u1fff\u2c00-\u2dff\u3040-\uffff]+|[^\s]/g) || [];
}

function _mergeSpans(spans) {
    const out = [];
    for (const s of spans) {
        if (!s.text) continue;
        if (out.length && out[out.length - 1].changed === s.changed) out[out.length - 1].text += s.text;
        else out.push({ text: s.text, changed: s.changed });
    }
    return out;
}

function inlineDiff(lineA, lineB) {
    const ta = _tokens(lineA), tb = _tokens(lineB);
    const hs = hunks(ta, tb);
    const sa = [], sb = [];
    let ia = 0, ib = 0;
    for (const h of hs) {
        if (h.a > ia) sa.push({ text: ta.slice(ia, h.a).join(""), changed: false });
        if (h.b > ib) sb.push({ text: tb.slice(ib, h.b).join(""), changed: false });
        if (h.an > 0) sa.push({ text: ta.slice(h.a, h.a + h.an).join(""), changed: true });
        if (h.bn > 0) sb.push({ text: tb.slice(h.b, h.b + h.bn).join(""), changed: true });
        ia = h.a + h.an;
        ib = h.b + h.bn;
    }
    if (ia < ta.length) sa.push({ text: ta.slice(ia).join(""), changed: false });
    if (ib < tb.length) sb.push({ text: tb.slice(ib).join(""), changed: false });
    return { a: _mergeSpans(sa), b: _mergeSpans(sb) };
}

const SPAN_MOST = 2000;

function changedSpans(list, side, l, linesA, linesB) {
    for (const h of list || []) {
        const at = h[side], n = h[side + "n"];
        if (l < at) return [];
        if (l >= at + n) continue;
        const i = l - at;
        if (!h.an || !h.bn || i >= h.an || i >= h.bn) return [];
        const la = String(linesA[h.a + i] ?? ""), lb = String(linesB[h.b + i] ?? "");
        if (la.length > SPAN_MOST || lb.length > SPAN_MOST) return [];
        const out = [];
        let c = 0;
        for (const sp of inlineDiff(la, lb)[side]) {
            if (sp.changed && sp.text.length) out.push({ a: c, b: c + sp.text.length });
            c += sp.text.length;
        }
        return out;
    }
    return [];
}

function escHtml(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function inlineHtml(spans, bg, fg) {
    return (spans || []).map(s => s.changed ? '<span style="background-color:' + bg + ';color:' + fg + '">' + escHtml(s.text) + "</span>" : escHtml(s.text)).join("");
}

function _sameLines(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
}

function merge3(base, left, right) {
    const sides = [{ lines: left, hunks: hunks(base, left), i: 0, off: 0 }, { lines: right, hunks: hunks(base, right), i: 0, off: 0 }];
    const out = [];
    let at = 0;
    const pushOk = lines => {
        if (!lines.length) return;
        const last = out[out.length - 1];
        if (last && last.kind === "ok") last.lines = last.lines.concat(lines);
        else out.push({ kind: "ok", lines: lines.slice() });
    };
    for (;;) {
        const heads = sides.filter(s => s.i < s.hunks.length).map(s => s.hunks[s.i].a);
        if (!heads.length) break;
        const start = Math.min(...heads), was = sides.map(s => s.off), from = sides.map(s => s.i);
        let end = start, grew = true;
        while (grew) {
            grew = false;
            for (const s of sides)
                while (s.i < s.hunks.length && s.hunks[s.i].a <= end) {
                    const h = s.hunks[s.i++];
                    end = Math.max(end, h.a + h.an);
                    s.off += h.bn - h.an;
                    grew = true;
                }
        }
        pushOk(base.slice(at, start));
        const [l, r] = sides.map((s, i) => s.lines.slice(start + was[i], end + s.off));
        if (sides[1].i === from[1] || _sameLines(l, r)) pushOk(l);
        else if (sides[0].i === from[0]) pushOk(r);
        else out.push({ kind: "conflict", base: base.slice(start, end), left: l, right: r });
        at = end;
    }
    pushOk(base.slice(at));
    return out;
}

function renderMerge3(chunks, choices) {
    const pick = choices || {};
    const out = [];
    let ci = 0;
    for (const ch of (chunks || [])) {
        if (ch.kind === "ok") { out.push(...ch.lines); continue; }
        const c = pick[ci++];
        if (c === "left") out.push(...ch.left);
        else if (c === "right") out.push(...ch.right);
        else if (c === "both") out.push(...ch.left, ...ch.right);
        else if (c === "base") out.push(...ch.base);
        else out.push("<<<<<<< LEFT", ...ch.left, "=======", ...ch.right, ">>>>>>> RIGHT");
    }
    return out;
}

function mergeConflicts(chunks) {
    const out = [];
    let line = 0, ci = 0;
    for (const ch of chunks || []) {
        if (ch.kind === "ok") { line += ch.lines.length; continue; }
        out.push({ index: ci++, line, left: ch.left, right: ch.right, base: ch.base });
        line += ch.left.length;
    }
    return out;
}
function mergeOpen(chunks, choices) {
    const pick = choices || {};
    return mergeConflicts(chunks).filter(c => !["left", "right", "both", "base"].includes(pick[c.index])).length;
}
function parseConflicts(lines) {
    const arr = Array.isArray(lines) ? lines : String(lines || "").split("\n");
    const out = [];
    for (let i = 0; i < arr.length; i++) {
        if (!arr[i].startsWith("<<<<<<<")) continue;
        const leftLabel = arr[i].slice(7).trim() || "HEAD";
        let baseStart = -1, sep = -1, end = -1;
        for (let j = i + 1; j < arr.length; j++) {
            if (sep < 0 && baseStart < 0 && arr[j].startsWith("|||||||")) baseStart = j;
            else if (sep < 0 && arr[j].startsWith("=======")) sep = j;
            else if (sep >= 0 && arr[j].startsWith(">>>>>>>")) { end = j; break; }
        }
        if (sep > i && end > sep) {
            const leftEnd = baseStart > i ? baseStart : sep;
            out.push({
                start: i,
                sep,
                end,
                leftLabel,
                rightLabel: arr[end].slice(7).trim() || "INCOMING",
                left: arr.slice(i + 1, leftEnd),
                base: baseStart > i ? arr.slice(baseStart + 1, sep) : null,
                right: arr.slice(sep + 1, end)
            });
            i = end;
        }
    }
    return out;
}

function hasBase(conflict) { return !!conflict && !!conflict.base && typeof conflict.base.length === "number"; }

function resolveConflict(lines, conflict, choice) {
    const out = (Array.isArray(lines) ? lines : []).slice();
    if (!conflict) return out;
    let rep;
    if (choice === "left") rep = Array.from(conflict.left);
    else if (choice === "right") rep = Array.from(conflict.right);
    else if (choice === "base" && hasBase(conflict)) rep = Array.from(conflict.base);
    else rep = Array.from(conflict.left).concat(Array.from(conflict.right));
    out.splice(conflict.start, conflict.end - conflict.start + 1, ...rep);
    return out;
}

const DIR_WALK_PY = `import fnmatch, hashlib, json, os, sys
SKIP = {".git", "node_modules", "__pycache__"}
cfg = json.loads(sys.argv[1])
fast = bool(cfg.get("fast"))
pats = [p for p in cfg.get("exclude", []) if p]
def excluded(name, rel):
    if name in SKIP:
        return True
    for pat in pats:
        if fnmatch.fnmatch(name, pat) or fnmatch.fnmatch(rel, pat):
            return True
    return False
out = []
for root in sys.argv[2:]:
    seen = {}
    for dp, dns, fns in os.walk(root):
        rel_dp = "" if dp == root else os.path.relpath(dp, root)
        dns[:] = [d for d in dns if not excluded(d, d if not rel_dp else rel_dp + "/" + d)]
        for fn in fns + [d for d in dns if os.path.islink(os.path.join(dp, d))]:
            full = os.path.join(dp, fn)
            rel = os.path.relpath(full, root)
            if excluded(fn, rel):
                continue
            try:
                if os.path.islink(full):
                    seen[rel] = ["link:" + os.readlink(full), 0, 0]
                    continue
                if not os.path.isfile(full):
                    continue
                st = os.stat(full)
                mt = int(st.st_mtime)
                if fast:
                    seen[rel] = ["fast:" + str(st.st_size) + ":" + str(mt), st.st_size, mt]
                    continue
                h = hashlib.sha256()
                with open(full, "rb") as f:
                    for chunk in iter(lambda: f.read(1 << 20), b""):
                        h.update(chunk)
                seen[rel] = [h.hexdigest(), st.st_size, mt]
            except OSError:
                seen[rel] = ["", 0, 0]
    out.append(seen)
sys.stdout.reconfigure(errors="surrogateescape")
print(json.dumps(out, ensure_ascii=False))`;
const DIR_STATES = { same: "Giống nhau", changed: "Khác nhau", unread: "Không đọc được", leftOnly: "Chỉ có ở A", rightOnly: "Chỉ có ở B", thirdOnly: "Chỉ có ở C", partial: "Thiếu ở một bên" };

function parseExcludePatterns(exclude) {
    if (Array.isArray(exclude)) return exclude.map(s => String(s || "").trim()).filter(Boolean);
    return String(exclude || "").split(/[,;\n]/).map(s => s.trim()).filter(Boolean);
}

function dirDiffArgv(dirA, dirB, dirC, opts) {
    const dirs = [dirA, dirB, dirC].filter(d => typeof d === "string" && d.charAt(0) === "/");
    if (dirs.length < 2) return null;
    const cfg = JSON.stringify({ fast: !!(opts && opts.fast), exclude: parseExcludePatterns(opts && opts.exclude) });
    return ["python3", "-I", "-c", DIR_WALK_PY, cfg].concat(dirs);
}

function globMatch(text, pattern) {
    const p = String(pattern || "").trim().toLowerCase();
    if (!p) return true;
    const s = String(text || "").toLowerCase();
    if (p.indexOf("*") < 0 && p.indexOf("?") < 0) return s.indexOf(p) >= 0;
    const reSrc = "^" + p.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$";
    try {
        const re = new RegExp(reSrc);
        const base = s.indexOf("/") >= 0 ? s.slice(s.lastIndexOf("/") + 1) : s;
        return re.test(s) || re.test(base);
    } catch (e) {
        return s.indexOf(p) >= 0;
    }
}

function filterDirItems(items, stateFilter, namePattern) {
    const list = Array.isArray(items) ? items : [];
    const pats = parseExcludePatterns(namePattern);
    return list.filter(x => {
        if (stateFilter === "only") {
            if (x.status !== "leftOnly" && x.status !== "rightOnly" && x.status !== "thirdOnly" && x.status !== "partial") return false;
        } else if (stateFilter !== "all") {
            if (x.status === "same") return false;
        }
        if (pats.length && !pats.some(p => globMatch(x.rel, p))) return false;
        return true;
    });
}

function parseDirDiff(text, hasThird) {
    let sides;
    try { sides = JSON.parse(text); } catch (e) { return null; }
    if (!Array.isArray(sides)) return null;
    sides = sides.slice(0, hasThird ? 3 : 2);
    const all = new Set([].concat(...sides.map(m => Object.keys(m))));
    return Array.from(all).sort().map(rel => {
        const got = sides.map(m => m[rel] || null), here = got.filter(Boolean);
        let status = "same";
        if (here.length === 1) status = ["leftOnly", "rightOnly", "thirdOnly"][got.findIndex(Boolean)];
        else if (here.length < sides.length) status = "partial";
        else if (here.some(x => !x[0])) status = "unread";
        else if (here.some(x => x[0] !== here[0][0])) status = "changed";
        return {
            rel,
            status,
            inA: !!got[0],
            inB: !!got[1],
            inC: !!got[2],
            sizeA: got[0] ? got[0][1] : 0,
            sizeB: got[1] ? got[1][1] : 0,
            sizeC: got[2] ? got[2][1] : 0,
            mtimeA: got[0] && got[0].length > 2 ? got[0][2] : 0,
            mtimeB: got[1] && got[1].length > 2 ? got[1][2] : 0,
            mtimeC: got[2] && got[2].length > 2 ? got[2][2] : 0
        };
    });
}
function compareSteps(item, dirs) {
    const at = [item.inA, item.inB, item.inC], letters = "ABC";
    const used = [0, 1, 2].filter(i => dirs[i] && at[i]);
    if (used.length < 2) return [];
    const third = !!dirs[2];
    return [{ pair: third && used.length === 2 ? letters[used[0]] + " ↔ " + letters[used[1]] : "", paths: used.map(i => dirs[i] + "/" + item.rel) }];
}
function copySteps(item, dirs) {
    const at = [item.inA, item.inB, item.inC], letters = "ABC", out = [];
    if (item.status === "same") return out;
    for (const [i, j] of [[0, 1], [1, 0], [1, 2], [2, 1]])
        if (at[i] && dirs[i] && dirs[j]) out.push({ from: dirs[i] + "/" + item.rel, to: dirs[j] + "/" + item.rel, label: letters[i] + " → " + letters[j], over: at[j] });
    return out;
}
function onlyAt(item, dirs) {
    const i = ["leftOnly", "rightOnly", "thirdOnly"].indexOf(item.status);
    return i < 0 ? "" : dirs[i] + "/" + item.rel;
}
function lineEdit(old, next) {
    let p = 0, q = 0;
    const most = Math.min(old.length, next.length);
    while (p < most && old[p] === next[p]) p++;
    while (q < most - p && old[old.length - 1 - q] === next[next.length - 1 - q]) q++;
    if (p === old.length && p === next.length) return null;
    const mid = next.slice(p, next.length - q), last = old.length - 1;
    if (q) return { from: { l: p, c: 0 }, to: { l: old.length - q, c: 0 }, text: mid.map(l => l + "\n").join("") };
    if (p === old.length) return { from: { l: last, c: old[last].length }, to: { l: last, c: old[last].length }, text: mid.map(l => "\n" + l).join("") };
    if (!mid.length && p) return { from: { l: p - 1, c: old[p - 1].length }, to: { l: last, c: old[last].length }, text: "" };
    return { from: { l: p, c: 0 }, to: { l: last, c: old[last].length }, text: mid.join("\n") };
}

function copyFileArgv(src, dst) {
    if (typeof src !== "string" || typeof dst !== "string" || src.charAt(0) !== "/" || dst.charAt(0) !== "/") return null;
    return ["sh", "-c", 'mkdir -p -- "$(dirname -- "$2")" && cp -P --remove-destination -- "$1" "$2"', "sh", src, dst];
}

function gitStatusArgv(dir) {
    if (typeof dir !== "string" || dir.charAt(0) !== "/") return null;
    return ["sh", "-c", 'r=$(git -C "$1" rev-parse --show-toplevel 2>/dev/null) || exit 1; printf "#root\\n%s\\n#status\\n" "$r"; git -c core.quotePath=false -C "$r" status --porcelain=v1 -z -uall | tr "\\000" "\\036"', "sh", dir];
}

function _gitStatusKind(code) {
    if (code === "??") return "untracked";
    if (code.includes("U") || code === "AA" || code === "DD") return "conflict";
    if (code.includes("R") || code.includes("C")) return "renamed";
    if (code.includes("D")) return "deleted";
    if (code.includes("A")) return "added";
    return "modified";
}

function parseGitStatus(text) {
    const s = String(text || "");
    const rIdx = s.indexOf("#root\n");
    const stIdx = s.indexOf("\n#status\n");
    if (rIdx < 0 || stIdx < 0) return { root: "", files: [] };
    const root = s.slice(rIdx + 6, stIdx).trim();
    const body = s.slice(stIdx + 9);
    const files = [];
    if (body.includes("\0") || body.includes("\x1e")) {
        const parts = body.split(/[\0\x1e]/);
        for (let i = 0; i < parts.length; i++) {
            const entry = parts[i];
            if (entry.length < 4) continue;
            const code = entry.slice(0, 2);
            const rel = entry.slice(3);
            let origPath = "";
            if ((code[0] === "R" || code[0] === "C" || code[1] === "R" || code[1] === "C") && i + 1 < parts.length) {
                origPath = parts[++i];
            }
            files.push({ code, status: _gitStatusKind(code), path: rel, origPath });
        }
        return { root, files };
    }
    for (const line of body.split("\n")) {
        if (line.length < 4) continue;
        const code = line.slice(0, 2);
        let rel = line.slice(3).trim();
        let origPath = "";
        const arrow = rel.indexOf(" -> ");
        if (arrow >= 0) {
            origPath = rel.slice(0, arrow);
            rel = rel.slice(arrow + 4);
        }
        if (rel.startsWith('"') && rel.endsWith('"')) rel = rel.slice(1, -1);
        files.push({ code, status: _gitStatusKind(code), path: rel, origPath });
    }
    return { root, files };
}

function _safeRel(rel) {
    return typeof rel === "string" && rel.length > 0 && rel.charAt(0) !== "/" && !/(^|\/)\.\.(\/|$)/.test(rel) && rel.indexOf("\0") < 0;
}

function gitShowArgv(root, rel) {
    if (typeof root !== "string" || root.charAt(0) !== "/" || !_safeRel(rel)) return null;
    return ["git", "-C", root, "show", "HEAD:" + rel];
}

function gitStageArgv(root, rel) {
    if (typeof root !== "string" || root.charAt(0) !== "/" || !_safeRel(rel)) return null;
    return ["git", "--literal-pathspecs", "-C", root, "add", "--", rel];
}

function gitUnstageArgv(root, rel) {
    if (typeof root !== "string" || root.charAt(0) !== "/" || !_safeRel(rel)) return null;
    return ["git", "--literal-pathspecs", "-C", root, "reset", "-q", "--", rel];
}

function gitDiscardArgv(root, rel, status) {
    if (typeof root !== "string" || root.charAt(0) !== "/" || !_safeRel(rel)) return null;
    if (status === "untracked") return ["gio", "trash", "--", root + "/" + rel];
    return ["git", "--literal-pathspecs", "-C", root, "checkout", "--", rel];
}

function gitCommitArgv(root, message) {
    const msg = String(message || "").trim();
    if (typeof root !== "string" || root.charAt(0) !== "/" || !msg) return null;
    return ["git", "-C", root, "commit", "-m", msg];
}

const VCS_STATUS_SH = [
    'd="$1"',
    'if r=$(git -C "$d" rev-parse --show-toplevel 2>/dev/null); then printf "#kind\\ngit\\n#root\\n%s\\n#status\\n" "$r"; git -c core.quotePath=false -C "$r" status --porcelain=v1 -z -uall | tr "\\000" "\\036"; exit 0; fi',
    'if command -v hg >/dev/null && r=$(cd -- "$d" && HGPLAIN=1 hg root 2>/dev/null); then printf "#kind\\nhg\\n#root\\n%s\\n#status\\n" "$r"; cd -- "$r" && HGPLAIN=1 hg status -0; exit 0; fi',
    'if command -v svn >/dev/null && r=$(LC_ALL=C.UTF-8 svn info --show-item wc-root -- "$d" 2>/dev/null); then printf "#kind\\nsvn\\n#root\\n%s\\n#status\\n" "$r"; cd -- "$r" && LC_ALL=C.UTF-8 svn status; exit 0; fi',
    'if t=$(command -v brz || command -v bzr) && r=$("$t" root -- "$d" 2>/dev/null); then printf "#kind\\nbzr\\n#root\\n%s\\n#status\\n" "$r"; cd -- "$r" && "$t" status --short; exit 0; fi',
    'exit 1'
].join("\n");
const VCS_RUN_SH = 'cd -- "$1" || exit 1; shift; if [ "$1" = "{bzr}" ]; then shift; t=$(command -v brz || command -v bzr) || exit 127; exec "$t" "$@"; fi; exec "$@"';

function vcsStatusArgv(dir) {
    if (typeof dir !== "string" || dir.charAt(0) !== "/") return null;
    return ["sh", "-c", VCS_STATUS_SH, "sh", dir];
}

function _hgStatus(code) {
    return { M: "modified", A: "added", R: "deleted", "!": "deleted", "?": "untracked" }[code] || "";
}
function _svnStatus(line) {
    const c0 = line[0], c1 = line[1], c6 = line[6];
    if (c0 === "C" || c1 === "C" || c6 === "C") return "conflict";
    if (c0 === "?") return "untracked";
    if (c0 === "A") return "added";
    if (c0 === "D" || c0 === "!") return "deleted";
    if (c0 === "M" || c0 === "R" || c0 === "~" || c1 === "M") return "modified";
    return "";
}
function _bzrStatus(code) {
    if (code[0] === "?") return "untracked";
    if (code[0] === "C") return "conflict";
    if (code[0] === "R") return "renamed";
    if (code[1] === "N") return "added";
    if (code[1] === "D" || code[0] === "-") return "deleted";
    if (code[1] === "M" || code[1] === "K" || code[2] === "*") return "modified";
    return "";
}

function parseVcsStatus(text) {
    const none = { kind: "", root: "", files: [] };
    const s = String(text || "");
    const k = s.indexOf("#kind\n"), r = s.indexOf("\n#root\n");
    if (k < 0 || r < 0) return none;
    const kind = s.slice(k + 6, r).trim();
    if (kind === "git") return Object.assign({ kind }, parseGitStatus(s.slice(r + 1)));
    const st = s.indexOf("\n#status\n", r + 1);
    if (st < 0) return none;
    const root = s.slice(r + 7, st).trim(), body = s.slice(st + 9), files = [];
    if (kind === "hg") {
        for (const e of body.split("\0")) {
            const status = e.length > 2 ? _hgStatus(e[0]) : "";
            if (status) files.push({ code: e[0], status, path: e.slice(2), origPath: "" });
        }
    } else if (kind === "svn") {
        for (const line of body.split("\n")) {
            const status = line.length > 8 && line[7] === " " ? _svnStatus(line) : "";
            if (status) files.push({ code: line.slice(0, 7).replace(/\s+$/, ""), status, path: line.slice(8), origPath: "" });
        }
    } else if (kind === "bzr") {
        for (const line of body.split("\n")) {
            if (line.length < 5) continue;
            const code = line.slice(0, 3), status = _bzrStatus(code);
            if (!status) continue;
            let rel = line.slice(4), orig = "";
            const arrow = status === "renamed" ? rel.indexOf(" => ") : -1;
            if (arrow >= 0) { orig = rel.slice(0, arrow); rel = rel.slice(arrow + 4); }
            files.push({ code: code.trim(), status, path: rel, origPath: orig });
        }
    } else return none;
    return { kind, root, files };
}

function _vcsPath(kind, rel) { return kind === "hg" ? "path:" + rel : kind === "svn" ? rel + "@" : rel; }
function _vcsTool(kind) { return kind === "bzr" ? "{bzr}" : kind; }
function _vcsRun(root, argv) { return ["sh", "-c", VCS_RUN_SH, "sh", root].concat(argv); }
function _vcsOk(kind, root) { return ["hg", "svn", "bzr"].includes(kind) && typeof root === "string" && root.charAt(0) === "/"; }

function vcsShowArgv(kind, root, rel) {
    if (kind === "git") return gitShowArgv(root, rel);
    if (!_vcsOk(kind, root) || !_safeRel(rel)) return null;
    const base = kind === "hg" ? ["cat", "-r", "."] : kind === "svn" ? ["cat", "-r", "BASE"] : ["cat"];
    return _vcsRun(root, [_vcsTool(kind)].concat(base, ["--", _vcsPath(kind, rel)]));
}
function vcsDiscardArgv(kind, root, rel, status) {
    if (kind === "git") return gitDiscardArgv(root, rel, status);
    if (!_vcsOk(kind, root) || !_safeRel(rel)) return null;
    if (status === "untracked") return ["gio", "trash", "--", root + "/" + rel];
    const how = kind === "svn" ? ["revert"] : ["revert", "--no-backup"];
    return _vcsRun(root, [_vcsTool(kind)].concat(how, ["--", _vcsPath(kind, rel)]));
}
function vcsAddArgv(kind, root, rel) {
    if (kind === "git") return gitStageArgv(root, rel);
    if (!_vcsOk(kind, root) || !_safeRel(rel)) return null;
    return _vcsRun(root, [_vcsTool(kind), "add", "--", _vcsPath(kind, rel)]);
}
function vcsCommitArgv(kind, root, message) {
    if (kind === "git") return gitCommitArgv(root, message);
    const msg = String(message || "").trim();
    if (!_vcsOk(kind, root) || !msg) return null;
    return _vcsRun(root, [_vcsTool(kind), "commit", "-m", msg]);
}

function gitIsStaged(code) {
    const c = String(code || "");
    return c.length === 2 && c[0] !== " " && c[0] !== "?" && _gitStatusKind(c) !== "conflict";
}

function gitCanDiscard(code) {
    const c = String(code || "");
    return c.length === 2 && (c[1] !== " " || c === "??");
}

function parseCliMode(mode, args, outPath) {
    const list = (Array.isArray(args) ? args : []).filter(p => typeof p === "string" && p.length > 0);
    const m = String(mode || "");
    if (m === "merge" && list.length >= 3) return { mode: "merge", paths: list.slice(0, 3), out: String(outPath || list[3] || "") };
    if (m === "dirdiff" && list.length >= 2) return { mode: "dirdiff", paths: list.slice(0, 3), out: "" };
    if (m === "diff3" && list.length >= 3) return { mode: "diff3", paths: list.slice(0, 3), out: "" };
    if (m === "diff" && list.length >= 2) return { mode: "diff", paths: list.slice(0, 2), out: "" };
    return null;
}

if (typeof module !== "undefined") {
    module.exports = {
        LIMIT,
        compileFilter,
        normalizeLine,
        addSyncPoint,
        hunks,
        kindAt,
        kindAt3,
        hunkAt,
        twin,
        near,
        applyHunk,
        unifiedPatch,
        inlineDiff,
        changedSpans,
        compareSteps,
        vcsStatusArgv,
        parseVcsStatus,
        vcsShowArgv,
        vcsDiscardArgv,
        vcsAddArgv,
        vcsCommitArgv,
        addSyncPoint3,
        splitSync3,
        mergeConflicts,
        mergeOpen,
        escHtml,
        inlineHtml,
        merge3,
        renderMerge3,
        parseConflicts,
        hasBase, resolveConflict,
        parseExcludePatterns,
        dirDiffArgv,
        globMatch,
        filterDirItems,
        parseDirDiff,
        DIR_STATES,
        copySteps,
        onlyAt,
        lineEdit,
        copyFileArgv,
        gitStatusArgv,
        parseGitStatus,
        gitShowArgv,
        gitStageArgv,
        gitUnstageArgv,
        gitDiscardArgv,
        gitCommitArgv,
        gitIsStaged,
        gitCanDiscard,
        parseCliMode
    };
}
