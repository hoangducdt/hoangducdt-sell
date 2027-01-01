function parse(line) {
    try { const o = JSON.parse(line); return o && typeof o === "object" && typeof o.ev === "string" ? o : null; } catch (e) { return null; }
}

const MOST_LINKS = 100;
function isLink(s) { return (/^ed2k:\/\/\|file\|[^|\s]+\|\d+\|[a-f\d]{32}\|(?:[hp]=[^|\s]+\|)*\/(?:\|sources,[^|\s]+\|\/)?$/i.test(String(s || "")) || /^(?:https?|ftps?):\/\/[^\s/?#]+\S*$/i.test(String(s || ""))) && String(s).length <= 8192; }
function isMagnet(s) { return /^magnet:\?(\S*&)?xt=urn:bt(ih|mh):[0-9a-z]+(&\S*)?$/i.test(String(s || "")) && String(s).length <= 8192; }
function isTorrentPath(s) {
    const p = String(s || "");
    return p.length <= 4096 && /^\/[^\n\r\0]*\.torrent$/i.test(p) && p.split("/").indexOf("..") < 0 && p.split("/").indexOf(".") < 0;
}
function isRemoteTorrent(s) { return isLink(s) && /^https?:\/\/[^?#]+\.torrent([?#]|$)/i.test(String(s)); }
function isTorrent(s) { return isMagnet(s) || isTorrentPath(s) || isRemoteTorrent(s); }
function pathOf(s) {
    const t = String(s || "");
    if (!/^file:\/\/\//i.test(t)) return t;
    try { return decodeURIComponent(t.slice(7)); } catch (e) { return ""; }
}
function sources(list) { return (list || []).map(pathOf); }
function trimmed(raw) {
    let s = raw.replace(/^[('[]+/, "").replace(/[,;'\]]+$/, "");
    while (s.endsWith(")") && s.split(")").length > s.split("(").length) s = s.slice(0, -1);
    return s;
}
function links(text) {
    const out = [];
    for (const raw of String(text || "").split(/[\s<>"]+/)) {
        const s = pathOf(trimmed(raw));
        if ((isLink(s) || isTorrent(s)) && out.indexOf(s) < 0) out.push(s);
        if (out.length >= MOST_LINKS) break;
    }
    return out;
}
function given(env) {
    const n = Math.max(0, Math.min(MOST_LINKS, parseInt(env("SELL_APP_ARGC"), 10) || 0)), out = [];
    for (let i = 0; i < n; i++) {
        const s = pathOf(env("SELL_APP_ARG" + i));
        if (isLink(s) || isTorrent(s)) out.push(s);
    }
    return out;
}
function plainAdds(list, hash, dir, extra) {
    return list.map(url => isTorrent(url) ? { op: "add", url, dir, pick: true } : Object.assign({ op: "add", url, hash: list.length === 1 ? hash : "", dir }, extra || {}));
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
const MARKS = /[\u0300-\u036f]/g;
function plain(s) { return String(s || "").normalize("NFD").replace(MARKS, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase(); }
function shown(jobs, view, query) {
    const words = plain(query).split(/\s+/).filter(w => w), l = (jobs || []).filter(j => words.every(w => (plain(j.name) + "\n" + plain(j.url)).indexOf(w) >= 0));
    if (view === "done") return l.filter(j => j.state === "done").sort((a, b) => (b.ended || 0) - (a.ended || 0));
    const rest = l.filter(j => j.state !== "done");
    return view === "active" ? rest : rest.concat(shown(l, "done"));
}
function part(j) { return j.state === "done" || j.seeding ? 1 : j.size > 0 ? Math.max(0, Math.min(1, j.got / j.size)) : 0; }
function secondsLeft(j) { return j.state === "running" && !j.seeding && j.rate > 0 && j.size > j.got ? Math.ceil((j.size - j.got) / j.rate) : -1; }
function phase(j) {
    if (j.donkey && j.state === "running" && !j.peers) return "search";
    if (!j.torrent || j.state !== "running") return "";
    if (j.seeding) return "seeding";
    if (j.pick) return "pick";
    return j.size < 0 ? "meta" : "";
}
function clock(s) {
    if (!(s >= 0)) return "";
    const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, two = n => String(n).padStart(2, "0");
    return h ? h + ":" + two(m) + ":" + two(s % 60) : m + ":" + two(s % 60);
}
const FRESH = ["changed", "lost", "hash"];
function anyToPause(jobs) { return (jobs || []).some(j => ["queued", "waiting"].includes(j.state) || (j.state === "running" && !j.seeding)); }
function anyToResume(jobs) { return (jobs || []).some(j => ["paused", "waiting"].includes(j.state) || (j.state === "failed" && !FRESH.includes(j.trouble))); }
const AFTERS = ["", "close", "sleep", "off"];
const PAGE_ENDS = ["html", "htm", "php", "asp", "aspx", "jsp", "com", "net", "org", "vn", "io", "dev"];
function copied(text) {
    const parts = String(text || "").trim().split(/\s+/), l = links(text);
    if (!l.length || l.length !== new Set(parts).size) return [];
    const isFile = u => {
        if (isTorrent(u) || /^(ed2k|ftps?):/i.test(u)) return true;
        const m = /^https?:\/\/[^/?#]+\/[^?#]*\.([a-z\d]{1,5})(?:[?#]|$)/i.exec(u);
        return !!m && !PAGE_ENDS.includes(m[1].toLowerCase());
    };
    return l.every(isFile) ? l : [];
}
const VISIT_KEYS = { cookie: "cookie", referer: "page", "user-agent": "agent" };
function headers(text) {
    const visit = {}, more = [];
    for (const raw of String(text || "").split("\n")) {
        const line = raw.trim();
        if (!line) continue;
        const m = /^([!#$%&'*+.^_`|~\dA-Za-z-]+)\s*:\s*(\S.*)$/.exec(line);
        if (!m) return null;
        const key = VISIT_KEYS[m[1].toLowerCase()];
        if (key) visit[key] = m[2]; else more.push(m[1] + ": " + m[2]);
    }
    if (more.length) visit.more = more.join("\n");
    return visit;
}
function actions(j) {
    if (j.torrent) {
        return j.seeding ? ["files", "folder", "pause", "remove", "erase"] : torrentActions(j);
    }
    switch (j.state) {
    case "queued": case "running": return ["pause", "remove"];
    case "waiting": return ["resume", "pause", "remove"];
    case "paused": return ["resume", "remove"];
    case "failed": if (j.donkey) return ["resume", "restart", "remove"];
        return FRESH.includes(j.trouble) ? ["restart", "relink", "remove"] : ["resume", "restart", "relink", "remove"];
    default: return ["open", "folder", "remove", "erase"];
    }
}
function torrentActions(j) {
    switch (j.state) {
    case "queued": case "running": return ["files", "pause", "remove"];
    case "waiting": return ["resume", "pause", "remove"];
    case "paused": return ["resume", "files", "remove", "erase"];
    case "failed": return ["resume", "restart", "remove"];
    default: return ["files", "open", "folder", "remove", "erase"];
    }
}
function fileTree(files, want, got) {
    const out = [];
    (files || []).forEach((f, i) => {
        if (f.pad) return;
        const cut = f.path.lastIndexOf("/");
        out.push({ index: i, name: f.path.slice(cut + 1), dir: cut < 0 ? "" : f.path.slice(0, cut), size: f.size, want: !want || want.length !== files.length ? true : want[i] === true,
                   part: f.size > 0 && got ? Math.max(0, Math.min(1, (got[i] || 0) / f.size)) : 0 });
    });
    return out;
}
function wantedSize(tree, want) { return tree.reduce((n, f) => n + (want[f.index] ? f.size : 0), 0); }
function wantAll(tree, count, on) {
    const out = [];
    for (let i = 0; i < count; i++) out.push(false);
    if (on) for (const f of tree) out[f.index] = true;
    return out;
}
function chosenFrom(m) {
    const files = m && m.files;
    if (!files || !files.length) return null;
    return m.want && m.want.length === files.length ? m.want : wantAll(fileTree(files, null, null), files.length, true);
}
function swarm(h) {
    const part = (on, all) => all >= 0 ? on + " (" + all + ")" : String(on);
    return part(h.seeds || 0, h.swarmSeeds) + " / " + part(h.peers || 0, h.swarmPeers);
}
function trackerLines(text) {
    const out = [];
    for (const t of String(text || "").split(/\s+/)) if (/^(https?|udp|wss?):\/\/[^\s/]+/i.test(t) && t.length <= 2048 && out.indexOf(t) < 0) out.push(t);
    return out;
}
const SEED_RATIOS = [0, 100, 150, 200, 500];
const SEED_MINUTES = [0, 30, 60, 240, 1440];
const ENCRYPTION = ["allow", "force", "off"];
const UP_LIMITS = [0, 131072, 524288, 1048576, 5242880];
function looksVideo(url) { return /^https?:\/\/(?:(?:(?:www\.|m\.)?bilibili\.com\/(?:video|bangumi\/play)\/)|b23\.tv\/)[^\s]+/i.test(String(url || "")) || /^https?:\/\/[^?#]+\.(m3u8|mpd)([?#]|$)/i.test(String(url || "")); }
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
    write: "Không ghi được tệp", lost: "Tệp đang tải dở đã bị xoá hoặc sửa", unsafe: "Địa chỉ không an toàn",
    same: "Torrent này đang có trong danh sách", torrent: "Tệp torrent hoặc magnet hỏng, hoặc tên tệp bên trong không an toàn", libtorrent: "Cần gói libtorrent-rasterbar để tải torrent", amule: "Cần gói amule để tải liên kết eD2k",
    kept: "Tệp đã bị sửa hoặc thay sau khi tải nên được giữ lại; chọn “Bỏ khỏi danh sách, giữ tệp” nếu chỉ muốn bỏ dòng này", trash: "Không đưa được tệp vào thùng rác",
    edproxy: "Liên kết eD2k chỉ đi qua proxy HTTP hoặc SOCKS5"
};
const REFUSALS = { amule: "Cần gói amule để tải liên kết eD2k", edoptions: "Liên kết eD2k đã có sẵn mã kiểm, hãy để trống ô mã kiểm tra", link: "Không phải liên kết tải được", twice: "Liên kết này đang có trong danh sách", dir: "Không dùng được thư mục này", trash: "Không đưa được tệp vào thùng rác", kept: "Tệp đã bị sửa hoặc thay sau khi tải nên được giữ lại; chọn “Bỏ khỏi danh sách, giữ tệp” nếu chỉ muốn bỏ dòng này", visit: "Header không hợp lệ", login: "Không đọc được đăng nhập của trình duyệt cho trang này", engine: "Cần gói yt-dlp để đọc đăng nhập của trình duyệt", hash: "Mã kiểm tra phải là SHA-256 hoặc SHA-512" };
function troubleText(code) { return TROUBLES[code] || TROUBLES.status; }
function refusalText(why) { return REFUSALS[why] || ""; }

const LIMITS = [0, 524288, 1048576, 2097152, 5242880, 10485760, 26214400];
const ACTIVE = [1, 2, 3, 5];
const PARTS = [1, 2, 4, 8, 16, 32];
function totalRate(jobs) { return (jobs || []).reduce((n, j) => n + (j.state === "running" && !j.seeding ? j.rate || 0 : 0), 0); }

const LOOKS = ["map", "bars", "grid"];
const PART_TEXTS = { done: "Xong", run: "Đang tải", slow: "Chậm", new: "Vừa chia thêm", wait: "Chờ thử lại", idle: "Chưa tới lượt", paused: "Đã tạm dừng", failed: "Lỗi" };
const ONE_LINE = { ftp: "FTP chỉ tải bằng một kết nối", server: "Máy chủ không cho chia nhỏ tệp này", small: "Tệp nhỏ, không cần chia", one: "Cài đặt đang chọn một kết nối cho mỗi tệp" };
function splits(j) { return !!j && !j.media && !j.torrent && !j.donkey && j.state !== "done"; }
function partState(p, jobState) { return p.state !== "idle" ? p.state : jobState === "paused" || jobState === "failed" ? jobState : "idle"; }
function pieces(m, jobState) {
    return (m && m.parts || []).map((p, i) => ({ n: i + 1, from: p.from, to: p.to, at: p.at, got: p.at - p.from, size: p.to < 0 ? -1 : p.to - p.from, rate: p.rate || 0, state: partState(p, jobState) }));
}
function activeFirst(list) { return list.filter(p => p.state !== "done").concat(list.filter(p => p.state === "done")); }
function spans(list, size) {
    const out = [];
    if (!(size > 0)) return out;
    for (const p of list) {
        const last = out[out.length - 1];
        if (p.at <= p.from) continue;
        if (last && last.state === "done" && p.state === "done" && last.to === p.from) last.to = p.at;
        else out.push({ from: p.from, to: p.at, state: p.state, head: p.state !== "done" });
    }
    return out.map(s => ({ x: s.from / size, w: (s.to - s.from) / size, state: s.state, head: s.head }));
}
function cells(list, size, count) {
    const out = [];
    if (!(size > 0)) return out;
    for (let i = 0, k = 0; i < count; i++) {
        const from = size * i / count, to = size * (i + 1) / count;
        while (k < list.length - 1 && list[k].to <= from) k++;
        const p = list[k];
        if (!p) { out.push({ state: "left", part: -1 }); continue; }
        const writing = p.state !== "done" && p.at >= from && p.at < to && p.at > p.from;
        out.push({ state: writing ? "head" : p.at >= to || p.state === "done" ? p.state : "left", part: k });
    }
    return out;
}

if (typeof module !== "undefined") module.exports = { LOOKS, PART_TEXTS, ONE_LINE, splits, pieces, activeFirst, spans, cells, looksVideo, listed, qualities, subsOf, SOUNDS, BOXES, LOGINS, LOGIN_NAMES, mediaOf, toggled, copied, headers, anyToPause, anyToResume, AFTERS, parse, isLink, links, given, plainAdds, hashOf, addForm, ticked, VIEWS, shown, part, secondsLeft, clock, actions, TROUBLES, REFUSALS, troubleText, refusalText, LIMITS, ACTIVE, PARTS, totalRate, swarm, chosenFrom, isMagnet, isTorrent, pathOf, sources, phase, fileTree, wantedSize, wantAll, trackerLines, SEED_RATIOS, SEED_MINUTES, ENCRYPTION, UP_LIMITS };
