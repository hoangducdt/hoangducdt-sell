const VIDEO = ["mkv", "mp4", "m4v", "webm", "mov", "avi", "wmv", "flv", "mpg", "mpeg", "m2ts", "mts", "ts", "ogv", "3gp", "vob"];
const MUSIC = ["mp3", "flac", "ogg", "oga", "opus", "m4a", "aac", "wav", "wma", "aiff", "aif", "ape", "wv", "mka"];
const SUBS = ["srt", "vtt", "ass", "ssa"];
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3, 4];
const LOOPS = ["none", "list", "one"];
const MAX_PLACES = 200, LONG = 8 * 60000, BEGUN = 30000, LEFT = 60000;

function _ext(p) { const b = String(p || "").split("/").pop(), i = b.lastIndexOf("."); return i > 0 ? b.slice(i + 1).toLowerCase() : ""; }
function _stem(p) { const b = String(p || "").split("/").pop(), i = b.lastIndexOf("."); return i > 0 ? b.slice(0, i) : b; }
function kindOf(p) { const e = _ext(p); return VIDEO.indexOf(e) >= 0 ? "video" : MUSIC.indexOf(e) >= 0 ? "music" : ""; }
function filters(kind) { return (kind === "video" ? VIDEO : kind === "music" ? MUSIC : VIDEO.concat(MUSIC)).map(e => "*." + e); }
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
function gain(volume) { return Math.pow(_within(volume, 0, 1), 3); }

function loadState(text) {
    const out = { volume: 1, muted: false, loop: "none", places: {} };
    let s = null;
    try { s = JSON.parse(text); } catch (e) { return out; }
    if (!s || typeof s !== "object" || s.v !== 1) return out;
    if (typeof s.volume === "number" && isFinite(s.volume)) out.volume = _within(s.volume, 0, 1);
    out.muted = s.muted === true;
    if (LOOPS.indexOf(s.loop) >= 0) out.loop = s.loop;
    const p = s.places && typeof s.places === "object" && !Array.isArray(s.places) ? s.places : {};
    for (const k of Object.keys(p))
        if (k.charAt(0) === "/" && Array.isArray(p[k]) && p[k].length === 3 && p[k].every(n => typeof n === "number" && isFinite(n) && n >= 0)) out.places[k] = p[k];
    return out;
}
function saveState(s) { return JSON.stringify({ v: 1, volume: s.volume, muted: s.muted, loop: s.loop, places: s.places }); }
function keepPlace(s, path, at, length, now) {
    const places = Object.assign({}, s.places);
    delete places[path];
    if (length >= LONG && at >= BEGUN && at < length - LEFT) places[path] = [Math.round(at), Math.round(length), now];
    const extra = Object.keys(places).sort((a, b) => places[b][2] - places[a][2]).slice(MAX_PLACES);
    for (const k of extra) delete places[k];
    return Object.assign({}, s, { places });
}
function placeOf(s, path, length) {
    const p = Object.prototype.hasOwnProperty.call(s.places, path) ? s.places[path] : null;
    return p && Math.abs(p[1] - length) < 2000 ? p[0] : 0;
}

function _ms(t) {
    const m = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})$/.exec(t);
    return m ? ((Number(m[1] || 0) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 + Number((m[4] + "00").slice(0, 3)) : -1;
}
function _safe(s) { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
function _marked(s) {
    return s.split(/(<\/?[a-zA-Z][^<>]*>|<\d[^<>]*>)/).map((part, i) => {
        if (i % 2 === 0) return _safe(part.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, "\u00a0").replace(/&amp;/g, "&"));
        const m = /^<(\/?)([biu])>$/i.exec(part);
        return m ? "<" + m[1] + m[2].toLowerCase() + ">" : "";
    }).join("");
}
function _blocks(text, vtt) {
    const out = [];
    for (const block of text.split(/\n[ \t]*\n+/)) {
        if (vtt && /^\s*(NOTE|STYLE|REGION)\b/.test(block)) continue;
        const lines = block.split("\n"), i = lines.findIndex(l => l.indexOf("-->") >= 0);
        if (i < 0) continue;
        const m = /^\s*([\d:.,]+)\s*-->\s*([\d:.,]+)/.exec(lines[i]);
        if (m) out.push({ from: _ms(m[1]), to: _ms(m[2]), text: lines.slice(i + 1).map(l => _marked(l.trim())).filter(l => l).join("<br>") });
    }
    return out;
}
function _assText(raw) {
    let out = "", open = {}, drawing = false;
    for (const part of raw.split(/(\{[^}]*\})/)) {
        if (part.charAt(0) !== "{") { if (!drawing) out += _safe(part).replace(/\\N/g, "<br>").replace(/\\n/g, " ").replace(/\\h/g, "\u00a0"); continue; }
        for (const m of part.match(/\\(?:p\d+|[biu]\d+)(?=[\\}])/g) || []) {
            const k = m.charAt(1), on = Number(m.slice(2)) > 0;
            if (k === "p") drawing = on;
            else if (on !== !!open[k]) { out += on ? "<" + k + ">" : "</" + k + ">"; open[k] = on; }
        }
    }
    return out.trim();
}
function _ass(text) {
    const out = [];
    let events = false, cols = ["layer", "start", "end", "style", "name", "marginl", "marginr", "marginv", "effect", "text"];
    for (const line of text.split("\n")) {
        if (/^\s*\[/.test(line)) { events = /^\s*\[events\]/i.test(line); continue; }
        if (!events) continue;
        const f = /^Format:(.*)$/i.exec(line), d = /^Dialogue:(.*)$/i.exec(line);
        if (f) cols = f[1].split(",").map(c => c.trim().toLowerCase());
        if (!d) continue;
        const v = d[1].split(","), at = k => (v[cols.indexOf(k)] || "").trim();
        out.push({ from: _ms(at("start")), to: _ms(at("end")), text: _assText(v.slice(cols.length - 1).join(",")) });
    }
    return out;
}
function parseSubs(text, ext) {
    const t = String(text || "").replace(/^\ufeff/, "").replace(/\r\n?/g, "\n");
    const cues = (ext === "ass" || ext === "ssa" ? _ass(t) : _blocks(t, ext === "vtt")).filter(c => c.from >= 0 && c.to > c.from && c.text);
    cues.sort((a, b) => a.from - b.from);
    let last = 0;
    for (const c of cues) { last = Math.max(last, c.to); c.last = last; }
    return cues;
}
function cueAt(cues, ms, delay) {
    const t = ms - delay;
    let lo = 0, hi = cues.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cues[mid].from <= t) lo = mid + 1; else hi = mid; }
    const out = [];
    for (let i = lo - 1; i >= 0 && cues[i].last > t; i--) if (cues[i].to > t) out.unshift(cues[i].text);
    return out.join("<br>");
}
function subsFor(path, list) {
    const stem = _stem(path).toLowerCase(), out = [];
    if (!stem) return out;
    for (const p of list) {
        const name = p.split("/").pop(), low = _stem(name).toLowerCase();
        if (SUBS.indexOf(_ext(p)) < 0) continue;
        if (low === stem) out.unshift({ path: p, label: name });
        else if (low.indexOf(stem + ".") === 0) out.push({ path: p, label: name.slice(stem.length + 1) });
    }
    return out;
}
const PAGES = { vi: "CP1258", zh: "GB18030" };
const SUBS_READ = 'b="head -c 20000000"; case "$(head -c 2 < "$1" | od -An -tx1)" in " ff fe"|" fe ff") $b < "$1" | iconv -c -f UTF-16 -t UTF-8; exit ;; esac; if $b < "$1" | iconv -f UTF-8 -t UTF-8 > /dev/null 2>&1; then exec $b < "$1"; fi; $b < "$1" | iconv -c -f "$2" -t UTF-8';
const SUBS_SH = '[ -f "$1" ] && [ "$(stat -Lc %s -- "$1")" -le 20000000 ] || exit 3; exec timeout 15 sh -c "$3" sh "$1" "$2"';
function subsArgv(path, lang) { return ["sh", "-c", SUBS_SH, "sh", path, PAGES[lang] || "CP1252", SUBS_READ]; }
function subsKind(path) { return _ext(path); }

const COVER_SH = 'k=$(printf "%s\\n" "$1" "$(stat -Lc %Y -- "$1")" | md5sum) || exit 1; o="$2/${k%% *}.jpg"; [ -s "$o" ] && { printf "%s\\n" "$o"; exit 0; }; mkdir -p -- "$2" || exit 1; t="$2/.$$.jpg"; '
    + 'make() { timeout 20 ffmpeg -v error -nostdin -y -i "file:$1" -an -map 0:v:0 -frames:v 1 -vf "scale=\'min(640,iw)\':-2" "file:$t" 2> /dev/null && [ -s "$t" ]; }; '
    + 'make "$1" || { d=${1%/*}; b=$(find "${d:-/}/" -maxdepth 1 -type f \\( -iname "cover.jpg" -o -iname "cover.png" -o -iname "folder.jpg" -o -iname "front.jpg" \\) 2> /dev/null | sort | head -n 1); [ -n "$b" ] && make "$b"; } || { rm -f -- "$t"; exit 0; }; '
    + 'mv -f -- "$t" "$o" && printf "%s\\n" "$o"; cd "$2" && ls -t | tail -n +301 | xargs -r rm -f --';
function coverArgv(path, cache) { return ["sh", "-c", COVER_SH, "sh", path, cache]; }

function trackLabel(lang, title, i) {
    const l = lang && lang !== "und" ? lang : "";
    return title ? title + (l ? " · " + l : "") : l || String(i + 1);
}
function problem(code, exists) { return !exists ? "missing" : code === 1 || code === 2 ? "unreadable" : "other"; }
const LANGS = { Vietnamese: "Tiếng Việt", English: "Tiếng Anh", Chinese: "Tiếng Trung", Japanese: "Tiếng Nhật", Korean: "Tiếng Hàn", French: "Tiếng Pháp", German: "Tiếng Đức", Spanish: "Tiếng Tây Ban Nha", Russian: "Tiếng Nga", Thai: "Tiếng Thái" };
function langKey(name) { return Object.prototype.hasOwnProperty.call(LANGS, name) ? LANGS[name] : name; }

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
    const p = m.do === "open" ? _local(m.to) : "";
    return p ? { do: "open", to: p } : null;
}
const BUS_SH = 'out=$(bash "$1" 2>&1) || { printf "%s\\n" "$out" >&2; [ -x "$2" ] || exit 4; }; exec "$2" mpris --name "$3"';
function busArgv(repo, bindir, name) { return ["sh", "-c", BUS_SH, "sh", repo + "/scripts/files-build.sh", bindir + "/sell-files", name]; }

if (typeof module !== "undefined")
    module.exports = { SPEEDS, LOOPS, MAX_PLACES, kindOf, filters, subFilters, follow, nextLoop, speedStep, gain, loadState, saveState, keepPlace, placeOf, parseSubs, cueAt, subsFor, subsArgv, subsKind, coverArgv, trackLabel, LANGS, langKey, problem, dropped, busCommand, busArgv };
