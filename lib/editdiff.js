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

function hunks(a, b) {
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
    return String(s || "").match(/\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu) || [];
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
    const hl = hunks(base, left), hr = hunks(base, right);
    const out = [];
    let bi = 0, il = 0, ir = 0;
    const pushOk = lines => {
        if (!lines.length) return;
        if (out.length && out[out.length - 1].kind === "ok") out[out.length - 1].lines.push(...lines);
        else out.push({ kind: "ok", lines: lines.slice() });
    };
    while (il < hl.length || ir < hr.length) {
        const nl = il < hl.length ? hl[il].a : base.length;
        const nr = ir < hr.length ? hr[ir].a : base.length;
        const next = Math.min(nl, nr);
        if (next > bi) { pushOk(base.slice(bi, next)); bi = next; }
        let end = next;
        let hasL = false, hasR = false;
        let lStart = left.length, lEnd = 0, rStart = right.length, rEnd = 0;
        let grew = true;
        while (grew) {
            grew = false;
            while (il < hl.length && (hl[il].a < end || (hl[il].a === end && (!hasL && !hasR || hl[il].an === 0 && hl[il].a === next)))) {
                const h = hl[il++];
                if (!hasL) { lStart = h.b; hasL = true; }
                lEnd = Math.max(lEnd, h.b + h.bn);
                if (h.a + h.an > end) { end = h.a + h.an; grew = true; }
                if (end === next && h.an === 0 && !grew) break;
            }
            while (ir < hr.length && (hr[ir].a < end || (hr[ir].a === end && (!hasL && !hasR || hr[ir].an === 0 && hr[ir].a === next)))) {
                const h = hr[ir++];
                if (!hasR) { rStart = h.b; hasR = true; }
                rEnd = Math.max(rEnd, h.b + h.bn);
                if (h.a + h.an > end) { end = h.a + h.an; grew = true; }
                if (end === next && h.an === 0 && !grew) break;
            }
        }
        const bSeg = base.slice(next, end);
        const lSeg = hasL ? left.slice(lStart, lEnd) : bSeg.slice();
        const rSeg = hasR ? right.slice(rStart, rEnd) : bSeg.slice();
        if (hasL && !hasR) pushOk(lSeg);
        else if (hasR && !hasL) pushOk(rSeg);
        else if (_sameLines(lSeg, rSeg)) pushOk(lSeg);
        else out.push({ kind: "conflict", base: bSeg, left: lSeg, right: rSeg });
        bi = end;
    }
    if (bi < base.length) pushOk(base.slice(bi));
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

function resolveConflict(lines, conflict, choice) {
    const out = (Array.isArray(lines) ? lines : []).slice();
    if (!conflict) return out;
    let rep;
    if (choice === "left") rep = conflict.left;
    else if (choice === "right") rep = conflict.right;
    else if (choice === "base" && Array.isArray(conflict.base)) rep = conflict.base;
    else rep = conflict.left.concat(conflict.right);
    out.splice(conflict.start, conflict.end - conflict.start + 1, ...rep);
    return out;
}

const DIR_WALK_PY = `import hashlib, os, sys
SKIP = {".git", "node_modules", "__pycache__"}
for idx, root in enumerate(sys.argv[1:]):
    if not root or not os.path.isdir(root):
        continue
    print(f"#D{idx}")
    for dp, dns, fns in os.walk(root):
        dns[:] = [d for d in sorted(dns) if d not in SKIP]
        for fn in sorted(fns):
            full = os.path.join(dp, fn)
            if os.path.islink(full) or not os.path.isfile(full):
                continue
            rel = os.path.relpath(full, root).replace(os.sep, "/")
            try:
                st = os.stat(full)
                h = hashlib.sha256()
                with open(full, "rb") as f:
                    for chunk in iter(lambda: f.read(65536), b""):
                        h.update(chunk)
                print(f"{rel}\\t{h.hexdigest()}\\t{st.st_size}")
            except OSError:
                print(f"{rel}\\tERR\\t0")`;

function dirDiffArgv(dirA, dirB, dirC) {
    const dirs = [dirA, dirB, dirC].filter(d => typeof d === "string" && d.charAt(0) === "/");
    if (dirs.length < 2) return null;
    return ["python3", "-I", "-c", DIR_WALK_PY].concat(dirs);
}

function parseDirDiff(text, hasThird) {
    const maps = [{}, {}, {}];
    let cur = -1;
    for (const line of String(text || "").split("\n")) {
        if (line === "#D0") { cur = 0; continue; }
        if (line === "#D1") { cur = 1; continue; }
        if (line === "#D2") { cur = 2; continue; }
        if (cur < 0 || !line) continue;
        const p = line.split("\t");
        if (p.length >= 3) maps[cur][p[0]] = { hash: p[1], size: Number(p[2]) || 0 };
    }
    const all = new Set([...Object.keys(maps[0]), ...Object.keys(maps[1]), ...(hasThird ? Object.keys(maps[2]) : [])]);
    const out = [];
    for (const rel of [...all].sort()) {
        const a = maps[0][rel] || null, b = maps[1][rel] || null, c = hasThird ? (maps[2][rel] || null) : null;
        let status = "same";
        if (!hasThird) {
            if (a && !b) status = "leftOnly";
            else if (!a && b) status = "rightOnly";
            else if (a && b && a.hash !== b.hash) status = "changed";
        } else {
            const present = [a, b, c].filter(Boolean);
            if (present.length === 1) status = a ? "leftOnly" : b ? "rightOnly" : "thirdOnly";
            else if (present.length < 3) status = "partial";
            else if (a.hash !== b.hash || b.hash !== c.hash) status = "changed";
        }
        out.push({ rel, status, inA: !!a, inB: !!b, inC: !!c, sizeA: a ? a.size : 0, sizeB: b ? b.size : 0, sizeC: c ? c.size : 0 });
    }
    return out;
}

function copyFileArgv(src, dst) {
    if (typeof src !== "string" || typeof dst !== "string" || src.charAt(0) !== "/" || dst.charAt(0) !== "/") return null;
    return ["sh", "-c", 'mkdir -p -- "$(dirname -- "$2")" && cp -f -- "$1" "$2"', "sh", src, dst];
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

function gitShowArgv(root, rel) {
    if (typeof root !== "string" || root.charAt(0) !== "/" || !rel || /(^|\/)\.\.(\/|$)/.test(rel)) return null;
    return ["git", "-C", root, "show", "HEAD:" + rel];
}

if (typeof module !== "undefined") {
    module.exports = {
        LIMIT,
        hunks,
        kindAt,
        hunkAt,
        twin,
        near,
        applyHunk,
        inlineDiff,
        escHtml,
        inlineHtml,
        merge3,
        renderMerge3,
        parseConflicts,
        resolveConflict,
        dirDiffArgv,
        parseDirDiff,
        copyFileArgv,
        gitStatusArgv,
        parseGitStatus,
        gitShowArgv
    };
}
