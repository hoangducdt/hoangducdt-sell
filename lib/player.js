const VIDEO = ["mkv", "mp4", "m4v", "webm", "mov", "avi", "wmv", "flv", "mpg", "mpeg", "m2ts", "mts", "ts", "ogv", "3gp", "vob"];
const MUSIC = ["mp3", "flac", "ogg", "oga", "opus", "m4a", "aac", "wav", "wma", "aiff", "aif", "ape", "wv", "mka"];
const DISCS = ["iso", "ifo", "bdmv"];
const LISTS = ["m3u", "m3u8", "pls"];
const SUBS = ["srt", "vtt", "ass", "ssa", "sub", "idx", "sup", "smi", "ttml", "lrc"];
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3, 4];
const LOOPS = ["none", "list", "one"];
const MAX_PLACES = 200, MAX_MARKS = 100, LONG = 8 * 60000, BEGUN = 30000, LEFT = 60000;

function _ext(p) { const b = String(p || "").split("/").pop(), i = b.lastIndexOf("."); return i > 0 ? b.slice(i + 1).toLowerCase() : ""; }
function kindOf(p) { const e = _ext(p); return VIDEO.indexOf(e) >= 0 || DISCS.indexOf(e) >= 0 ? "video" : MUSIC.indexOf(e) >= 0 ? "music" : ""; }
function isList(p) { return LISTS.indexOf(_ext(p)) >= 0; }
function treeArgv(dir) { return ["sh", "-c", 'cd -- "$1" && find "$PWD" -maxdepth 8 -name ".*" ! -path "$PWD" -prune -o -type f -print0 | head -z -n 20000', "sh", dir]; }
function tree(text, order) { return String(text || "").split("\0").filter(p => p.charAt(0) === "/" && kindOf(p) && !isDisc(p)).sort(order); }
function isDisc(p) { return DISCS.indexOf(_ext(p)) >= 0; }
function filters(kind) { return (kind === "video" ? VIDEO : kind === "music" ? MUSIC : VIDEO.concat(MUSIC, DISCS, LISTS)).map(e => "*." + e); }
function subFilters() { return SUBS.map(e => "*." + e); }

function follow(i, n, loop) {
    if (n < 1 || i < 0) return -1;
    if (loop === "one") return i;
    return i + 1 < n ? i + 1 : loop === "list" ? 0 : -1;
}
function nextLoop(loop) { return LOOPS[(LOOPS.indexOf(loop) + 1) % LOOPS.length]; }
function speedStep(rate, dir) {
    const list = dir > 0 ? SPEEDS.filter(s => s > rate + 0.001) : SPEEDS.filter(s => s < rate - 0.001).reverse();
    return list.length ? list[0] : dir > 0 ? SPEEDS[SPEEDS.length - 1] : SPEEDS[0];
}
function _within(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function cleanEq(e) {
    const src = e && typeof e === "object" ? e : {}, list = Array.isArray(src.gains) ? src.gains : [];
    const num = v => typeof v === "number" && isFinite(v) ? _within(v, -20, 20) : 0;
    return { on: src.on === true, pre: num(src.pre), gains: Array.from({ length: 10 }, (_, i) => num(list[i])), level: src.level === true, squeeze: src.squeeze === true, wide: src.wide === true };
}
function loadState(text) {
    const out = { volume: 1, muted: false, loop: "none", eq: cleanEq(null), places: {}, marks: {} };
    let s = null;
    try { s = JSON.parse(text); } catch (e) { return out; }
    if (!s || typeof s !== "object" || s.v !== 1) return out;
    if (typeof s.volume === "number" && isFinite(s.volume)) out.volume = _within(s.volume, 0, 2);
    out.muted = s.muted === true;
    if (LOOPS.indexOf(s.loop) >= 0) out.loop = s.loop;
    out.eq = cleanEq(s.eq);
    const p = s.places && typeof s.places === "object" && !Array.isArray(s.places) ? s.places : {};
    for (const k of Object.keys(p))
        if (k.charAt(0) === "/" && Array.isArray(p[k]) && p[k].length === 3 && p[k].every(n => typeof n === "number" && isFinite(n) && n >= 0)) out.places[k] = p[k];
    const m = s.marks && typeof s.marks === "object" && !Array.isArray(s.marks) ? s.marks : {};
    for (const k of Object.keys(m).slice(-MAX_PLACES)) {
        const list = (Array.isArray(m[k]) ? m[k] : []).filter(x => Array.isArray(x) && typeof x[0] === "number" && isFinite(x[0]) && x[0] >= 0 && typeof x[1] === "string").slice(0, MAX_MARKS);
        if (list.length) out.marks[k] = list;
    }
    return out;
}
function saveState(s) { return JSON.stringify({ v: 1, volume: s.volume, muted: s.muted, loop: s.loop, eq: s.eq, places: s.places, marks: s.marks }); }
function keepPlace(s, path, at, length, now) {
    const places = Object.assign({}, s.places);
    delete places[path];
    if (length >= LONG && at >= BEGUN && at < length - LEFT) places[path] = [Math.round(at), Math.round(length), now];
    const extra = Object.keys(places).sort((a, b) => places[b][2] - places[a][2]).slice(MAX_PLACES);
    for (const k of extra) delete places[k];
    return Object.assign({}, s, { places });
}
function marksOf(s, path) { return Object.prototype.hasOwnProperty.call(s.marks, path) ? s.marks[path] : []; }
function withMarks(s, path, list) {
    const marks = Object.assign({}, s.marks);
    delete marks[path];
    if (path && list.length) marks[path] = list.slice(0, MAX_MARKS);
    for (const k of Object.keys(marks).slice(0, -MAX_PLACES)) delete marks[k];
    return Object.assign({}, s, { marks });
}
function markAt(list, at, name) { return list.filter(x => x[0] !== Math.round(at)).concat([[Math.round(at), String(name || "").trim().slice(0, 200)]]).sort((a, b) => a[0] - b[0]); }
function placeOf(s, path, length) {
    const p = Object.prototype.hasOwnProperty.call(s.places, path) ? s.places[path] : null;
    return p && Math.abs(p[1] - length) < 2000 ? p[0] : 0;
}

function isSubs(p) { return SUBS.indexOf(_ext(p)) >= 0; }

const COVER_SH = 'k=$(printf "%s\\n" "$1" "$(stat -Lc %Y -- "$1")" | md5sum) || exit 1; o="$2/${k%% *}.jpg"; [ -s "$o" ] && { printf "%s\\n" "$o"; exit 0; }; mkdir -p -- "$2" || exit 1; t="$2/.$$.jpg"; '
    + 'make() { timeout 20 ffmpeg -v error -nostdin -y -i "file:$1" -an -map 0:v:0 -frames:v 1 -vf "scale=\'min(640,iw)\':-2" "file:$t" 2> /dev/null && [ -s "$t" ]; }; '
    + 'make "$1" || { d=${1%/*}; b=$(find "${d:-/}/" -maxdepth 1 -type f \\( -iname "cover.jpg" -o -iname "cover.png" -o -iname "folder.jpg" -o -iname "front.jpg" \\) 2> /dev/null | sort | head -n 1); [ -n "$b" ] && make "$b"; } || { rm -f -- "$t"; exit 0; }; '
    + 'mv -f -- "$t" "$o" && printf "%s\\n" "$o"; cd "$2" && ls -t | tail -n +301 | xargs -r rm -f --';
function coverArgv(path, cache) { return ["sh", "-c", COVER_SH, "sh", path, cache]; }

function trackLabel(lang, title, i) {
    const l = lang && lang !== "und" ? lang : "";
    return title ? title + (l ? " · " + l : "") : l || String(i + 1);
}
function _local(uri) {
    const s = String(uri);
    if (s.indexOf("file:///") !== 0) return "";
    try { return decodeURIComponent(s.slice(7)); } catch (e) { return ""; }
}
function dropped(urls) { const out = []; for (const u of urls || []) { const p = _local(u); if (p) out.push(p); } return out; }

const PLAIN = ["play", "pause", "toggle", "stop", "next", "prev", "quit"];
function busCommand(line) {
    let m = null;
    try { m = JSON.parse(line); } catch (e) { return null; }
    if (!m || typeof m !== "object") return null;
    if (PLAIN.indexOf(m.do) >= 0) return { do: m.do };
    const num = typeof m.to === "number" && isFinite(m.to);
    if (m.do === "seek" && num) return { do: "seek", to: Math.max(0, m.to) };
    if (m.do === "volume" && num) return { do: "volume", to: _within(m.to, 0, 1) };
    if (m.do === "rate" && num && m.to > 0) return { do: "rate", to: _within(m.to, SPEEDS[0], SPEEDS[SPEEDS.length - 1]) };
    if (m.do === "loop" && LOOPS.indexOf(m.to) >= 0) return { do: "loop", to: m.to };
    const p = m.do === "open" ? _local(m.to) || (/^https?:\/\/\S+$/.test(m.to) ? m.to : "") : "";
    return p ? { do: "open", to: p } : null;
}
const BUS_SH = 'out=$(bash "$1" 2>&1) || { printf "%s\\n" "$out" >&2; [ -x "$2" ] || exit 4; }; exec "$2" mpris --name "$3"';
function busArgv(repo, bindir, name) { return ["sh", "-c", BUS_SH, "sh", repo + "/scripts/files-build.sh", bindir + "/sell-files", name]; }

if (typeof module !== "undefined")
    module.exports = { isList, treeArgv, tree, marksOf, withMarks, markAt, SPEEDS, LOOPS, MAX_PLACES, kindOf, isDisc, isSubs, filters, subFilters, follow, nextLoop, speedStep, cleanEq, loadState, saveState, keepPlace, placeOf, coverArgv, trackLabel, dropped, busCommand, busArgv };
