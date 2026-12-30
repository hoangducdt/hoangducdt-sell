function parse(line) {
    try { const o = JSON.parse(line); return o && typeof o === "object" && typeof o.ev === "string" ? o : null; } catch (e) { return null; }
}

const MOST_LINKS = 100;
function isLink(s) { return /^https?:\/\/[^\s/?#]+\S*$/i.test(String(s || "")) && String(s).length <= 8192; }
function trimmed(raw) {
    let s = raw.replace(/^[('[]+/, "").replace(/[,;'\]]+$/, "");
    while (s.endsWith(")") && s.split(")").length > s.split("(").length) s = s.slice(0, -1);
    return s;
}
function links(text) {
    const out = [];
    for (const raw of String(text || "").split(/[\s<>"]+/)) {
        const s = trimmed(raw);
        if (isLink(s) && out.indexOf(s) < 0) out.push(s);
        if (out.length >= MOST_LINKS) break;
    }
    return out;
}
function given(env) {
    const n = Math.max(0, Math.min(MOST_LINKS, parseInt(env("SELL_APP_ARGC"), 10) || 0)), out = [];
    for (let i = 0; i < n; i++) if (isLink(env("SELL_APP_ARG" + i))) out.push(env("SELL_APP_ARG" + i));
    return out;
}
function hashOf(text) {
    const s = String(text || "").trim().split(/\s+/)[0].toLowerCase();
    return /^([0-9a-f]{64}|[0-9a-f]{128})$/.test(s) ? s : "";
}

function addForm(address, sum) {
    const l = links(address), typed = String(sum || "").trim() !== "";
    const hashShown = l.length < 2, hash = hashShown ? hashOf(sum) : "";
    const badHash = hashShown && typed && !hash;
    return { links: l, hashShown, badHash, hash, ready: l.length > 0 && !badHash };
}

function ticked(jobs, moving) {
    const by = {};
    for (const m of moving || []) by[m.id] = m;
    return (jobs || []).map(j => by[j.id] && j.state === "running" ? by[j.id] : j);
}
const VIEWS = ["all", "active", "done"];
function shown(jobs, view) {
    const l = jobs || [];
    if (view === "done") return l.filter(j => j.state === "done").sort((a, b) => (b.ended || 0) - (a.ended || 0));
    const rest = l.filter(j => j.state !== "done");
    return view === "active" ? rest : rest.concat(shown(l, "done"));
}
function part(j) { return j.state === "done" ? 1 : j.size > 0 ? Math.max(0, Math.min(1, j.got / j.size)) : 0; }
function secondsLeft(j) { return j.state === "running" && j.rate > 0 && j.size > j.got ? Math.ceil((j.size - j.got) / j.rate) : -1; }
function clock(s) {
    if (!(s >= 0)) return "";
    const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, two = n => String(n).padStart(2, "0");
    return h ? h + ":" + two(m) + ":" + two(s % 60) : m + ":" + two(s % 60);
}
const FRESH = ["changed", "lost", "hash"];
function actions(j) {
    switch (j.state) {
    case "queued": case "running": return ["pause", "remove"];
    case "waiting": return ["resume", "pause", "remove"];
    case "paused": return ["resume", "remove"];
    case "failed": return FRESH.includes(j.trouble) ? ["restart", "relink", "remove"] : ["resume", "restart", "relink", "remove"];
    default: return ["open", "folder", "remove"];
    }
}
function looksVideo(url) { return /^https?:\/\/[^?#]+\.(m3u8|mpd)([?#]|$)/i.test(String(url || "")); }
const COMMON_HEIGHTS = [2160, 1440, 1080, 720, 480];
function listed(found) { return !!(found && found.entries && found.entries.length); }
function qualities(found) { return found ? [0].concat(listed(found) ? COMMON_HEIGHTS : found.heights || [], [-1]) : []; }
function subsOf(found) { return listed(found) ? ["vi", "en"] : (found && found.subs) || []; }
const SOUNDS = ["", "mp3", "m4a", "opus", "flac", "wav"];
const BOXES = ["", "mp4", "mkv", "webm"];
const LOGINS = ["", "edge", "brave", "firefox", "chrome", "chromium", "vivaldi"];
const LOGIN_NAMES = { edge: "Edge", brave: "Brave", firefox: "Firefox", chrome: "Chrome", chromium: "Chromium", vivaldi: "Vivaldi" };
function mediaOf(o) {
    const m = {};
    if (o.quality) m.quality = o.quality;
    if (o.login) m.login = o.login;
    if (o.quality < 0) {
        if (o.sound) m.sound = o.sound;
        return m;
    }
    if (o.box) m.box = o.box;
    if (o.subs && o.subs.length) {
        m.subs = o.subs;
        if (o.loose) m.loose = true;
    }
    return m;
}
function toggled(list, x) { return list.indexOf(x) >= 0 ? list.filter(y => y !== x) : list.concat([x]); }
const TROUBLES = {
    engine: "Cần gói yt-dlp để tải video", nomedia: "Không thấy video nào ở liên kết này", locked: "Video này được khoá bản quyền, không tải được",
    denied: "Máy chủ từ chối, có thể liên kết đã hết hạn", gone: "Liên kết không còn trên máy chủ", status: "Máy chủ trả lời không như mong đợi",
    changed: "Tệp trên máy chủ đã đổi so với lúc bắt đầu tải", space: "Hết chỗ trống trên ổ đĩa", network: "Mất kết nối", hash: "Mã kiểm tra không khớp, tệp có thể đã bị sửa",
    write: "Không ghi được tệp", lost: "Tệp đang tải dở đã bị xoá hoặc sửa", unsafe: "Địa chỉ không an toàn"
};
const REFUSALS = { link: "Không phải liên kết tải được", twice: "Liên kết này đang có trong danh sách", dir: "Không dùng được thư mục này", hash: "Mã kiểm tra phải là SHA-256 hoặc SHA-512" };
function troubleText(code) { return TROUBLES[code] || TROUBLES.status; }
function refusalText(why) { return REFUSALS[why] || ""; }

const LIMITS = [0, 524288, 1048576, 2097152, 5242880, 10485760, 26214400];
const ACTIVE = [1, 2, 3, 5];
const PARTS = [1, 2, 4, 8];
function totalRate(jobs) { return (jobs || []).reduce((n, j) => n + (j.state === "running" ? j.rate || 0 : 0), 0); }

if (typeof module !== "undefined") module.exports = { looksVideo, listed, qualities, subsOf, SOUNDS, BOXES, LOGINS, LOGIN_NAMES, mediaOf, toggled, parse, isLink, links, given, hashOf, addForm, ticked, VIEWS, shown, part, secondsLeft, clock, actions, TROUBLES, REFUSALS, troubleText, refusalText, LIMITS, ACTIVE, PARTS, totalRate };
