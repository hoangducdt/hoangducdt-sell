const UNIT = 96 / 72, GAP = 12, MIN_ZOOM = 0.1, MAX_ZOOM = 8, MAX_BASE = 2600, MAX_PLACES = 200;
const ZOOMS = [0.1, 0.25, 0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5, 6, 8];
const FITS = ["width", "page", "free"];

function _within(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function turned(size, rot) { return rot % 180 ? [size[1], size[0]] : size; }
function turn(x, y, size, rot) { return rot === 90 ? [size[1] - y, x] : rot === 180 ? [size[0] - x, size[1] - y] : rot === 270 ? [y, size[0] - x] : [x, y]; }
function unturn(x, y, size, rot) { return rot === 90 ? [y, size[1] - x] : rot === 180 ? [size[0] - x, size[1] - y] : rot === 270 ? [size[0] - y, x] : [x, y]; }
function layout(pages, scale, rot) {
    const tops = [], heights = [];
    let y = GAP, width = 0;
    for (const p of pages) {
        const s = turned(p, rot), h = Math.round(s[1] * scale);
        tops.push(y);
        heights.push(h);
        y += h + GAP;
        width = Math.max(width, s[0] * scale);
    }
    return { tops, heights, width, height: y };
}
function pageAt(tops, y) {
    let lo = 0, hi = tops.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (tops[mid] <= y) lo = mid + 1; else hi = mid; }
    return Math.max(0, lo - 1);
}
function shown(l, y, height) {
    if (!l.tops.length) return { first: 0, last: -1 };
    return { first: pageAt(l.tops, y), last: pageAt(l.tops, y + height) };
}
function slotPage(slot, slots, first, count) {
    const p = first + (((slot - first) % slots) + slots) % slots;
    return p < count ? p : -1;
}
function slotsFor(pages, scale, rot, height) {
    const least = pages.slice(0, 20000).reduce((n, p) => Math.min(n, turned(p, rot)[1]), Infinity);
    return pages.length ? _within(Math.ceil(height / (least * scale + GAP)) + 3, 3, 60) : 0;
}
function covers(outer, inner) { return !!outer && outer[0] <= inner[0] + 0.5 && outer[1] <= inner[1] + 0.5 && outer[0] + outer[2] >= inner[0] + inner[2] - 0.5 && outer[1] + outer[3] >= inner[1] + inner[3] - 0.5; }
function seenPart(size, rot, x, y, w, h, pad) {
    const a = unturn(x - pad, y - pad, size, rot), b = unturn(x + w + pad, y + h + pad, size, rot);
    const x1 = _within(Math.min(a[0], b[0]), 0, size[0]), y1 = _within(Math.min(a[1], b[1]), 0, size[1]), x2 = _within(Math.max(a[0], b[0]), 0, size[0]), y2 = _within(Math.max(a[1], b[1]), 0, size[1]);
    return x2 - x1 > 1 && y2 - y1 > 1 ? [x1, y1, x2 - x1, y2 - y1] : null;
}
function clampZoom(z) { return _within(z, MIN_ZOOM, MAX_ZOOM); }
function zoomStep(z, dir) {
    const list = dir > 0 ? ZOOMS.filter(v => v > z * 1.005) : ZOOMS.filter(v => v < z * 0.995).reverse();
    return list.length ? list[0] : dir > 0 ? MAX_ZOOM : MIN_ZOOM;
}
function fitZoom(fit, pages, page, rot, vw, vh) {
    if (!pages.length || vw <= 0 || vh <= 0) return 1;
    const w = Math.max.apply(null, pages.slice(0, 5000).map(p => turned(p, rot)[0])), h = turned(pages[_within(page, 0, pages.length - 1)], rot)[1];
    const wide = (vw - GAP * 2) / w;
    return clampZoom((fit === "page" ? Math.min(wide, (vh - GAP * 2) / h) : wide) / UNIT);
}
function baseScale(size, scale) { return Math.min(scale, MAX_BASE / Math.max(size[0], size[1])); }

function nearest(rects, x, y) {
    let best = -1, far = Infinity;
    const n = rects.length / 4;
    for (let i = 0; i < n; i++) {
        const a = rects[i * 4], b = rects[i * 4 + 1], c = rects[i * 4 + 2], d = rects[i * 4 + 3];
        if (c <= a || d <= b) continue;
        const dy = y < b ? b - y : y > d ? y - d : 0, dx = x < a ? a - x : x > c ? x - c : 0;
        const s = dy * 1000 + dx;
        if (s < far) { far = s; best = i; }
    }
    return best;
}
function caretAt(rects, x, y) {
    const i = nearest(rects, x, y);
    return i < 0 ? 0 : x > (rects[i * 4] + rects[i * 4 + 2]) / 2 ? i + 1 : i;
}
function over(rects, x, y) {
    const i = nearest(rects, x, y);
    return i >= 0 && x >= rects[i * 4] - 2 && x <= rects[i * 4 + 2] + 2 && y >= rects[i * 4 + 1] && y <= rects[i * 4 + 3];
}
function lineBoxes(rects, from, to) {
    const out = [];
    for (let i = Math.max(0, from); i < Math.min(to, rects.length / 4); i++) {
        const a = rects[i * 4], b = rects[i * 4 + 1], c = rects[i * 4 + 2], d = rects[i * 4 + 3], l = out[out.length - 1];
        if (c <= a || d <= b) continue;
        if (l && Math.min(l[3], d) - Math.max(l[1], b) > 0.5 * Math.min(l[3] - l[1], d - b) && a >= l[0] - 1) { l[1] = Math.min(l[1], b); l[2] = Math.max(l[2], c); l[3] = Math.max(l[3], d); }
        else out.push([a, b, c, d]);
    }
    return out;
}
function wordAt(breaks, chars, i) {
    let a = 0, b = chars;
    for (const k of breaks) { if (k < i) a = k + 1; else if (k > i) { b = k; break; } else return [i, i + 1]; }
    return [a, b];
}
function before(a, b) { return a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1]); }
function ordered(a, b) { return before(a, b) ? [a, b] : [b, a]; }
function partOf(sel, page, chars) {
    if (!sel) return null;
    const s = ordered(sel[0], sel[1]);
    if (page < s[0][0] || page > s[1][0]) return null;
    const from = page === s[0][0] ? s[0][1] : 0, to = page === s[1][0] ? s[1][1] : chars;
    return to > from ? [from, to] : null;
}
function linkAt(links, x, y) { return (links || []).find(l => x >= l.rect[0] && x <= l.rect[2] && y >= l.rect[1] && y <= l.rect[3]) || null; }
function safeUri(u) { const s = String(u || "").trim(); return /^(https?:\/\/|mailto:)[^\s\x00-\x1f]+$/i.test(s) ? s : ""; }

function nextHit(hits, now, dir) {
    if (!hits.length) return -1;
    return now < 0 ? (dir > 0 ? 0 : hits.length - 1) : (now + dir + hits.length) % hits.length;
}
function firstHit(hits, page) { const i = hits.findIndex(h => h.page >= page); return i < 0 ? 0 : i; }
function section(outline, page) {
    let out = -1;
    for (let i = 0; i < outline.length; i++) if (outline[i].page !== undefined && outline[i].page <= page && (out < 0 || outline[i].page >= outline[out].page)) out = i;
    return out;
}
function openRows(outline, closed) {
    const out = [];
    let skip = Infinity;
    for (let i = 0; i < outline.length; i++) {
        const o = outline[i];
        if (o.depth > skip) continue;
        const kids = i + 1 < outline.length && outline[i + 1].depth > o.depth, shut = kids && !!closed[i];
        skip = shut ? o.depth : Infinity;
        out.push({ index: i, title: o.title, depth: o.depth, page: o.page === undefined ? -1 : o.page, kids, shut });
    }
    return out;
}

function pageRange(text, count) {
    const s = String(text || "").replace(/\s+/g, "");
    if (!s) return "";
    const out = [];
    for (const part of s.split(",")) {
        const m = /^(\d{1,6})(?:-(\d{1,6}))?$/.exec(part), a = m ? Number(m[1]) : 0, b = m && m[2] ? Number(m[2]) : a;
        if (a < 1 || b < a || b > count) return null;
        out.push(a === b ? String(a) : a + "-" + b);
    }
    return out.join(",");
}
function printArgv(path, printer, range, copies, title) {
    const a = ["sh", "-c", 'exec lp "$@"', "sh"];
    if (printer) a.push("-d", printer);
    if (range) a.push("-P", range);
    return a.concat(["-n", String(_within(Math.round(copies) || 1, 1, 99)), "-t", title, "--", path]);
}

function loadState(text) {
    const out = { side: "", dark: false, places: {} };
    let s = null;
    try { s = JSON.parse(text); } catch (e) { return out; }
    if (!s || typeof s !== "object" || s.v !== 1) return out;
    if (s.side === "outline" || s.side === "thumbs") out.side = s.side;
    out.dark = s.dark === true;
    const p = s.places && typeof s.places === "object" && !Array.isArray(s.places) ? s.places : {};
    const num = v => typeof v === "number" && isFinite(v) && v >= 0;
    for (const k of Object.keys(p)) {
        const v = p[k];
        if (k.charAt(0) === "/" && v && num(v.page) && num(v.part) && num(v.zoom) && num(v.when) && FITS.indexOf(v.fit) >= 0) out.places[k] = { page: Math.floor(v.page), part: Math.min(1, v.part), zoom: clampZoom(v.zoom), fit: v.fit, rot: [90, 180, 270].indexOf(v.rot) >= 0 ? v.rot : 0, when: v.when };
    }
    return out;
}
function saveState(s) { return JSON.stringify({ v: 1, side: s.side, dark: s.dark, places: s.places }); }
function keepPlace(s, path, place) {
    const places = Object.assign({}, s.places);
    places[path] = place;
    for (const k of Object.keys(places).sort((a, b) => places[b].when - places[a].when).slice(MAX_PLACES)) delete places[k];
    return Object.assign({}, s, { places });
}
function placeOf(s, path) { return Object.prototype.hasOwnProperty.call(s.places, path) ? s.places[path] : null; }

function message(line) { try { const m = JSON.parse(line); return m && typeof m === "object" && typeof m.ev === "string" ? m : null; } catch (e) { return null; } }
function workerArgv(repo, file, dir) { return ["bash", repo + "/scripts/pdf-open.sh", file, dir]; }

if (typeof module !== "undefined")
    module.exports = { UNIT, GAP, turn, unturn, slotsFor, covers, seenPart, MAX_PLACES, turned, layout, pageAt, shown, slotPage, clampZoom, zoomStep, fitZoom, baseScale, nearest, caretAt, over, lineBoxes, wordAt, ordered, partOf, linkAt, safeUri, nextHit, firstHit, section, openRows, pageRange, printArgv, loadState, saveState, keepPlace, placeOf, message, workerArgv };
