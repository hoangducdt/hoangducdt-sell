const ANSWERS = ["skip", "replace", "newer", "both", "stop", "go"];
const ERROR_KEYS = {
    exists: "Đã có mục cùng tên",
    missing: "Không còn tìm thấy mục này",
    dead: "Chương trình nền đã dừng giữa chừng, việc chưa xong",
    denied: "Không có quyền",
    space: "Hết chỗ trống",
    differs: "Bản chép khác bản gốc khi đọc lại",
    readonly: "Ổ chỉ đọc",
    name: "Tên không hợp lệ ở nơi này",
    big: "Tệp quá lớn cho ổ đích",
    device: "Ổ không trả lời",
    notdir: "Đích không phải thư mục",
    same: "Nguồn và đích là một",
    inside: "Không thể đưa thư mục vào chính nó",
    special: "Không chép được tệp đặc biệt",
    changed: "Tệp đã đổi trong lúc chép",
    type: "Không thay được thư mục bằng tệp hay ngược lại",
    kept: "Đã giữ bản cũ",
    unsent: "Có tệp sửa ở đây chưa tải lên nên chưa giải phóng được",
    notcloud: "Mục này không nằm trên ổ đám mây",
    nolink: "Chưa lấy được liên kết, thử lại sau",
    broken: "Gói bị hỏng hoặc không phải tệp nén; phần đọc được đã giữ lại",
    empty: "Gói không có gì bên trong",
    outside: "Đã bỏ mục trỏ ra ngoài thư mục giải nén",
    locked: "Cần cài 7zip để mở gói có mật khẩu loại này",
    tool: "Thiếu bubblewrap hoặc libarchive nên chưa nén / giải nén được",
    format: "Loại tệp này không nén / giải nén được",
    password: "Sai mật khẩu",
    other: "Không làm được"
};

function _abs(p) { return typeof p === "string" && p.charAt(0) === "/"; }
function _parent(p) { const i = p.lastIndexOf("/"); return i > 0 ? p.slice(0, i) : "/"; }
function _text(seg) {
    try { const s = decodeURIComponent(seg); return s.indexOf("\uFFFD") < 0 ? s : null; } catch (e) { return null; }
}
function _bytes(s) { return unescape(encodeURIComponent(s)).length; }

function copyLine(id, op, src, dir, names, check) {
    const list = (src || []).filter(_abs);
    if ((op !== "copy" && op !== "move") || !list.length || !_abs(dir)) return "";
    if (names && (names.length !== list.length || list.length !== (src || []).length)) return "";
    return JSON.stringify(Object.assign({ id, op, src: list, dir }, names ? { names } : {}, check ? { check: true } : {}));
}
function renameLine(id, path, name) { return JSON.stringify({ id, op: "rename", path, name }); }
function mkdirLine(id, dir, name) { return JSON.stringify({ id, op: "mkdir", dir, name }); }
function askLater(list, m) {
    const at = list.findIndex(c => c.id === m.id);
    return at >= 0 ? list.slice(0, at).concat([m], list.slice(at + 1)) : list.concat([m]);
}
function askDone(list, id) { return list.filter(c => c.id !== id); }
function answerLine(id, how, all) { return ANSWERS.indexOf(how) >= 0 ? JSON.stringify({ id, op: "answer", do: how, all: all === true }) : ""; }
function pausable(op) { return op === "copy" || op === "move"; }
function pauseLine(id, on) { return JSON.stringify({ id, op: on ? "pause" : "resume" }); }
function cancelLine(id) { return JSON.stringify({ id, op: "cancel" }); }

function cleanName(name) { return String(name || "").trim(); }
function nameProblem(name, names, own) {
    const s = String(name || "");
    if (!s.trim()) return "empty";
    if (s.indexOf("/") >= 0 || s.indexOf("\u0000") >= 0) return "slash";
    if (s === "." || s === "..") return "dot";
    if (_bytes(s) > 255) return "long";
    if (s !== own && (names || []).indexOf(s) >= 0) return "exists";
    return "";
}
function freshName(base, names) {
    const taken = new Set(names || []);
    if (!taken.has(base)) return base;
    const dot = base.lastIndexOf("."), stem = dot > 0 ? base.slice(0, dot) : base, ext = dot > 0 ? base.slice(dot) : "";
    let n = 2;
    while (taken.has(stem + " (" + n + ")" + ext)) n++;
    return stem + " (" + n + ")" + ext;
}

function clip(how, paths) {
    const seen = new Set(), list = [];
    for (const p of paths || []) if (_abs(p) && !seen.has(p)) { seen.add(p); list.push(p); }
    return { how: how === "cut" || how === "copy" ? how : "", paths: how === "cut" || how === "copy" ? list : [] };
}
function pasteOp(c) { return !c || !c.paths || !c.paths.length ? "" : c.how === "cut" ? "move" : c.how === "copy" ? "copy" : ""; }
function afterPaste(c) { return c && c.how === "cut" ? clip("", []) : c; }
function isCut(c, p) { return !!c && c.how === "cut" && c.paths.indexOf(p) >= 0; }

function undoFor(done) {
    if (!done) return null;
    if (done.op === "trash") return done.paths && done.paths.length ? { kind: "restore", paths: done.paths.slice() } : null;
    const made = (done.made || []).filter(m => m && _abs(m.to));
    if (!made.length) return null;
    if (["copy", "mkdir", "pack", "extract"].indexOf(done.op) >= 0) return { kind: "trash", paths: made.map(m => m.to) };
    if (done.op === "rename") {
        const from = made[0].from || "";
        const name = _text(from.slice(from.lastIndexOf("/") + 1));
        return name ? { kind: "rename", path: made[0].to, name } : null;
    }
    if (done.op === "move") {
        const groups = [];
        for (const m of made) {
            if (!_abs(m.from)) continue;
            const dir = _parent(m.from);
            let g = groups.find(x => x.dir === dir);
            if (!g) { g = { dir, src: [], names: [] }; groups.push(g); }
            g.src.push(m.to);
            g.names.push(m.from.slice(m.from.lastIndexOf("/") + 1));
        }
        return groups.length ? { kind: "move", groups } : null;
    }
    return null;
}

const TRASH_SH = 'st=0; i=0; for p; do i=$((i + 1)); if gio trash -- "$p" >&2; then echo "$i"; else st=1; fi; done; exit "$st"';
function undoPart(run, ok) { return { left: Math.max(0, (run ? run.left : 1) - 1), ok: !!(run ? run.ok : true) && !!ok }; }
function sameStamps(a, b) { return Array.isArray(a) && Array.isArray(b) && a.length > 0 && a.length === b.length && a.every((s, i) => s !== "" && s === b[i]); }
function trashed(paths, text) {
    const on = new Set(String(text || "").split("\n").filter(l => /^[0-9]+$/.test(l)).map(l => +l - 1));
    return { gone: paths.filter((p, i) => on.has(i)), left: paths.filter((p, i) => !on.has(i)) };
}
function trashArgv(paths) { return paths && paths.length ? ["sh", "-c", TRASH_SH, "sh"].concat(paths) : null; }
function restoreArgv(dir, paths) { return paths && paths.length ? ["bash", dir + "/scripts/trash-restore.sh"].concat(paths) : null; }

const _KEEP = { "%21": "!", "%24": "$", "%26": "&", "%27": "'", "%28": "(", "%29": ")", "%2A": "*", "%2B": "+", "%2C": ",", "%2F": "/", "%3A": ":", "%3D": "=", "%40": "@" };
const _SAFE = /^[A-Za-z0-9\-_.!~*'()$&+,/:=@]$/;
function _normPath(p) {
    return p.replace(/%([0-9A-Fa-f]{2})|%|([^%]+)/g, (m, hex, run) => {
        if (hex) { const c = parseInt(hex, 16), ch = String.fromCharCode(c); return c < 128 && _SAFE.test(ch) ? ch : "%" + hex.toUpperCase(); }
        if (run) return encodeURIComponent(run).replace(/%[0-9A-F]{2}/g, x => _KEEP[x] || x);
        return "%25";
    });
}
function _fileOf(uri) {
    const m = /^file:\/\/(localhost)?(\/[^#?]*)$/.exec(String(uri || "").trim());
    return m ? _normPath(m[2]) : "";
}
function dropPlan(urls, dest, internal) {
    const plan = { op: internal ? "move" : "copy", src: [], skipped: 0, foreign: 0 };
    if (!_abs(dest)) return plan;
    for (const u of urls || []) {
        const p = _fileOf(u);
        if (!p) { plan.foreign += 1; continue; }
        if (dest === p || dest.indexOf(p + "/") === 0 || (internal && _parent(p) === dest)) { plan.skipped += 1; continue; }
        if (plan.src.indexOf(p) < 0) plan.src.push(p);
    }
    return plan;
}
const CLOUD_DO = { keep: "pin", unkeep: "unpin", free: "free" };
const LINK_DO = { linkView: "share", linkEdit: "shareEdit", web: "web" };
function cloudLine(id, how, src) {
    const list = (src || []).filter(_abs);
    return CLOUD_DO[how] && list.length ? JSON.stringify({ id, op: "cloud", do: CLOUD_DO[how], src: list }) : "";
}
function statusLine(id, path) { return _abs(path) ? JSON.stringify({ id, op: "cloud", do: "status", path }) : ""; }
function linkLine(id, how, path) { return LINK_DO[how] && _abs(path) ? JSON.stringify({ id, op: "cloud", do: LINK_DO[how], path }) : ""; }
const BADGES = {
    online: { icon: "cloud", label: "Chỉ trên mạng", tone: "plain", fill: 0 },
    available: { icon: "check_circle", label: "Có sẵn trên máy", tone: "good", fill: 0 },
    pinned: { icon: "check_circle", label: "Luôn giữ trên máy", tone: "good", fill: 1 },
    dirty: { icon: "sync", label: "Đang đồng bộ", tone: "plain", fill: 0 },
    conflict: { icon: "error", label: "Xung đột", tone: "bad", fill: 1 }
};
const BADGE_OF = { online: "online", partial: "online", available: "available", pinned: "pinned", dirty: "dirty", local: "dirty", conflict: "conflict" };
function cloudBadge(e) { return e && BADGE_OF[e.c] ? Object.assign({}, BADGES[BADGE_OF[e.c]]) : null; }
function cloudItems(list) {
    const items = list || [];
    if (!items.length || items.some(e => !e || !e.c)) return [];
    const out = [items.every(e => e.k) ? "unkeep" : "keep"];
    if (items.some(e => e.d || e.k || e.c !== "online")) out.push("free");
    if (items.length === 1 && items[0].c !== "local") out.push("linkView", "linkEdit", "web");
    return out;
}
function dragPaths(path, sel) { return (sel || []).indexOf(path) >= 0 ? sel.slice() : [path]; }
function uriListText(paths) { return (paths || []).filter(_abs).map(p => "file://" + p + "\r\n").join(""); }
const CLIP_READ_SH = 't=$(wl-paste -l 2>/dev/null) || exit 0; if printf "%s\\n" "$t" | grep -qx "x-special/gnome-copied-files"; then echo G; exec wl-paste -n -t x-special/gnome-copied-files; elif printf "%s\\n" "$t" | grep -qx "text/uri-list"; then echo U; exec wl-paste -n -t text/uri-list; fi; exit 0';
function clipReadArgv() { return ["sh", "-c", CLIP_READ_SH]; }
function parseClipRead(text) {
    const lines = String(text || "").split(/\r?\n/);
    const kind = lines.shift();
    let how = "copy";
    if (kind === "G") { how = lines.shift(); if (how !== "copy" && how !== "cut") return { how: "", paths: [] }; }
    else if (kind !== "U") return { how: "", paths: [] };
    const paths = [];
    for (const l of lines) {
        const p = _fileOf(l);
        if (p && paths.indexOf(p) < 0) paths.push(p);
    }
    return paths.length ? { how, paths } : { how: "", paths: [] };
}
function clipWriteArgv() { return ["wl-copy", "-t", "text/uri-list"]; }
function shared(c, yes) { return Object.assign({}, c, { local: !yes }); }
function pickPaste(own, sys) {
    const mine = own && own.paths ? own.paths : [];
    const theirs = sys && sys.paths ? sys.paths : [];
    if (mine.length && own.local) return own;
    if (!theirs.length) return mine.length ? own : clip("", []);
    if (mine.length === theirs.length && theirs.every(p => mine.indexOf(p) >= 0)) return own;
    return clip(sys.how, theirs);
}
function _seg(name) { return encodeURIComponent(name).replace(/%[0-9A-F]{2}/g, x => _KEEP[x] || x); }
const TEMPLATES_SH = 'cd -- "$1" 2>/dev/null || exit 0; find -L . -mindepth 1 -maxdepth 1 -type f -printf "%f\\0" 2>/dev/null; exit 0';
function templatesArgv(dir) { return ["sh", "-c", TEMPLATES_SH, "sh", dir]; }
function parseTemplates(text, dir, cmp) {
    const names = String(text || "").split("\u0000").filter(n => n && n.charAt(0) !== "." && n.indexOf("\uFFFD") < 0);
    return names.sort(cmp).slice(0, 100).map(name => ({ name, path: dir + "/" + _seg(name) }));
}
function newMenu(templates) {
    const out = [{ key: "new:folder", label: "Thư mục", check: -1 }, { key: "new:file", label: "Tài liệu văn bản", check: -1 }];
    if (templates && templates.length) out.push({ sep: true });
    for (const t of templates || []) out.push({ key: "tpl:" + t.path, text: t.name, check: -1 });
    return out;
}
const NEW_FILE_SH = 'cd -- "$1" || { [ -e "$1" ] && exit 13; exit 44; }; [ -e "./$2" ] || [ -L "./$2" ] && exit 17; [ -w . ] || exit 13; set -C; : > "./$2"';
function newFileArgv(dir, name) { return ["sh", "-c", NEW_FILE_SH, "sh", dir, name]; }
function newFileError(code) { return { 44: "missing", 13: "denied", 17: "exists" }[code] || "other"; }
const ROTATABLE = ["image/jpeg", "image/png", "image/bmp", "image/x-ms-bmp", "image/gif", "image/tiff"];
function rotatable(e) { return !!e && !e.d && !e.b && ROTATABLE.indexOf(e.m) >= 0 && _text(e.p) !== null; }
function rotateCommands(e) { return rotatable(e) ? [{ key: "rotateLeft", label: "Xoay trái", icon: "rotate_left" }, { key: "rotateRight", label: "Xoay phải", icon: "rotate_right" }] : []; }
function opposite(how) { return how === "left" ? "right" : "left"; }
function rotateArgv(dir, how, paths) { return ["bash", dir + "/scripts/image-rotate.sh", how].concat(paths || []); }
function errorKey(code) { return ERROR_KEYS[code] || ERROR_KEYS.other; }
function progressShare(p) {
    const r = p && p.allBytes > 0 ? p.bytes / p.allBytes : p && p.allFiles > 0 ? p.files / p.allFiles : 0;
    return Math.max(0, Math.min(1, r || 0));
}
const TRAIL = 60;
const TRAIL_EVERY = 500;
const RATE_SPAN = 4000;
function _pace(list, key) {
    const a = list[0], b = list[list.length - 1], span = b.at - a.at;
    return span >= 400 ? Math.max(0, b[key] - a[key]) * 1000 / span : -1;
}
function track(old, m, now) {
    const t = old || { worked: 0, rate: 0, left: -1, trail: [], trailAt: 0, marks: [] };
    const mark = { at: now, bytes: m.bytes || 0, files: m.files || 0 }, last = t.marks[t.marks.length - 1];
    const fresh = t.rest || !last;
    let marks = (fresh ? [] : t.marks).concat([mark]);
    while (marks.length > 2 && now - marks[1].at >= RATE_SPAN) marks = marks.slice(1);
    const worked = t.worked + (fresh ? 0 : Math.max(0, now - last.at)), share = progressShare(m);
    const rate = _pace(marks, "bytes"), pace = _pace(marks, "files");
    const out = { worked, marks, rest: false, share, name: m.name || "", bytes: mark.bytes, allBytes: m.allBytes || 0, files: mark.files, allFiles: m.allFiles || 0,
        flushing: m.flushing === true, rate: rate >= 0 ? rate : t.rate, left: t.left, trail: t.trail, trailAt: t.trailAt };
    if (rate >= 0 && worked - t.trailAt >= TRAIL_EVERY) {
        out.trail = t.trail.concat([rate]).slice(-TRAIL);
        out.trailAt = worked;
    }
    if (out.flushing) out.left = -1;
    if (out.flushing || worked < 1500) return out;
    const sized = out.allBytes > 0, speed = sized ? rate : pace, rest = sized ? out.allBytes - out.bytes : out.allFiles - out.files;
    if (rest <= 0) out.left = 0;
    else if (speed > 0) out.left = t.left < 0 ? rest / speed : t.left * 0.8 + rest / speed * 0.2;
    return out;
}
function rested(t) { return t ? Object.assign({}, t, { rest: true }) : t; }
function trailPoints(t, w, h) {
    const list = (t && t.trail) || [], top = Math.max(1, ...list) * 1.15;
    return list.length < 2 ? [] : list.map((v, i) => ({ x: i * w / (list.length - 1), y: h - v / top * h }));
}
function leftText(s) {
    if (!(s >= 0)) return null;
    const sec = s <= 9 ? Math.max(1, Math.ceil(s)) : Math.ceil(s / 5) * 5;
    if (sec < 60) return ["còn %1 giây", sec];
    const min = s < 60 ? 1 : Math.ceil(s / 60), h = Math.floor(min / 60), m = min % 60;
    if (!h) return ["còn %1 phút", min];
    return m ? ["còn %1 giờ %2 phút", h, m] : ["còn %1 giờ", h];
}
function jobPlaces(line) {
    let m = {};
    try { m = JSON.parse(line); } catch (e) { return { from: "", to: "" }; }
    const first = m.src && m.src.length ? String(m.src[0]) : "", at = first.lastIndexOf("/");
    return { from: at < 0 ? "" : first.slice(0, at) || "/", to: String(m.dir || "") };
}
const TELL_AFTER = 10000;
function worthTelling(job, t, front) { return !front && !!t && t.worked >= TELL_AFTER && ["copy", "move", "pack", "extract"].indexOf(job.op) >= 0; }

if (typeof module !== "undefined")
    module.exports = { undoPart, sameStamps, trashed, askLater, askDone, ANSWERS, copyLine, renameLine, mkdirLine, answerLine, cancelLine, cleanName, nameProblem, freshName, clip, pasteOp, afterPaste, isCut, undoFor, trashArgv, restoreArgv, uriListText, clipReadArgv, parseClipRead, clipWriteArgv, shared, pickPaste, templatesArgv, parseTemplates, newMenu, newFileArgv, newFileError, dropPlan, dragPaths, cloudLine, linkLine, statusLine, cloudBadge, cloudItems, rotatable, rotateCommands, opposite, rotateArgv, errorKey, progressShare, pausable, pauseLine, TRAIL, track, rested, trailPoints, leftText, jobPlaces, worthTelling };
