const HISTORY = 100, THUMBS = 200;
const _KEEP = { "%21": "!", "%24": "$", "%26": "&", "%27": "'", "%28": "(", "%29": ")", "%2A": "*", "%2B": "+", "%2C": ",", "%2F": "/", "%3A": ":", "%3D": "=", "%40": "@" };

function encode(p) {
    const s = String(p || "");
    if (s.charAt(0) !== "/") return "";
    return encodeURIComponent(s).replace(/%[0-9A-F]{2}/g, m => _KEEP[m] || m);
}

function shown(seg) {
    const s = String(seg || "");
    let t;
    try { t = decodeURIComponent(s); } catch (e) {
        t = s.replace(/((?:%[0-9A-Fa-f]{2})+)/g, run => {
            try { return decodeURIComponent(run); } catch (e2) {
                return run.replace(/%([0-9A-Fa-f]{2})/g, (m, h) => { const c = parseInt(h, 16); return c < 128 ? String.fromCharCode(c) : "\uFFFD"; });
            }
        });
    }
    return t.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, "");
}

function realPath(p) {
    try { return decodeURIComponent(String(p || "")); } catch (e) { return ""; }
}
function typeCommands(e, kindOf) {
    if (!e || e.d || e.b) return [];
    const p = realPath(e.p);
    if (p && kindOf && kindOf(p)) return [{ key: "wallpaper", label: "Đặt làm hình nền", icon: "wallpaper" }];
    return [];
}
const IMAGE_META_SH = 'printf "%s\\n" "$(timeout 3 file -L -b -- "$1" 2>/dev/null | head -n 1)"; command -v exiv2 >/dev/null 2>&1 && timeout 3 exiv2 -q -K Exif.Photo.DateTimeOriginal -Pv -- "$1" 2>/dev/null; exit 0';
function imageMetaArgv(p) { return ["sh", "-c", IMAGE_META_SH, "sh", p]; }
function _exifDate(text) {
    const m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(String(text || "").trim());
    if (!m || Number(m[1]) < 1800 || Number(m[2]) < 1 || Number(m[3]) < 1) return 0;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])).getTime();
}
function parseImageMeta(text) {
    const lines = String(text || "").split("\n");
    const dims = (lines[0] || "").match(/\d+\s*x\s*\d+/g) || [];
    const last = dims.length ? dims[dims.length - 1].split(/\s*x\s*/).map(Number) : [0, 0];
    return { w: last[0], h: last[1], taken: _exifDate(lines[1]) };
}
function tipRows(e, kinds) {
    if (!e) return [];
    if (e.b) return [["Loại", "Liên kết hỏng", "word"]];
    const rows = [e.d ? ["Loại", "Thư mục", "word"] : ["Loại", (kinds || {})[e.m] || e.m || "—", "text"]];
    if (e.t > 0) rows.push(["Ngày sửa", e.t, "date"]);
    if (!e.d) rows.push(["Kích thước", e.s || 0, "size"]);
    return rows;
}
const MAX_PINS = 30;
function pinName(p) { const s = String(p || ""); return shown(s.slice(s.lastIndexOf("/") + 1)) || s; }
function togglePin(pins, path) {
    const list = pins || [];
    if (list.indexOf(path) >= 0) return list.filter(p => p !== path);
    if (typeof path !== "string" || path.charAt(0) !== "/" || list.length >= MAX_PINS) return list;
    return list.concat([path]);
}
function _pins(v) {
    const out = [];
    for (const p of Array.isArray(v) ? v : []) if (typeof p === "string" && p.charAt(0) === "/" && out.indexOf(p) < 0 && out.length < MAX_PINS) out.push(p);
    return out;
}
const MOUNTS_SH = "exec cat /proc/self/mounts";
function mountsArgv() { return ["sh", "-c", MOUNTS_SH]; }
const _NET_FS = ["cifs", "smb3", "smbfs", "nfs", "nfs4", "fuse.sshfs", "davfs", "fuse.davfs2", "fuse.rclone"];
const _CLOUD_FS = { "fuse.onedrive": "OneDrive", "fuse.gdrive": "Google Drive" };
const _DRIVE_ROOTS = ["/mnt/", "/media/", "/run/media/"];
function _unoctal(s) { return s.replace(/\\([0-7]{3})/g, (m, o) => String.fromCharCode(parseInt(o, 8))); }
function _natural(a, b) {
    const x = a.toLowerCase().match(/\d+|\D+/g) || [], y = b.toLowerCase().match(/\d+|\D+/g) || [];
    for (let i = 0; i < Math.min(x.length, y.length); i++) {
        const nx = /^\d/.test(x[i]), ny = /^\d/.test(y[i]);
        const c = nx && ny ? Number(x[i]) - Number(y[i]) : nx !== ny ? (nx ? -1 : 1) : x[i] < y[i] ? -1 : x[i] > y[i] ? 1 : 0;
        if (c) return c;
    }
    return x.length - y.length;
}
const SPACE_SH = 'timeout 5 df -B1 --output=target,size,used,avail -- "$@" 2>/dev/null; exit 0';
function spaceArgv(paths) { return ["sh", "-c", SPACE_SH, "sh"].concat(paths || []); }
function parseSpace(text) {
    const out = {};
    for (const line of String(text || "").split("\n").slice(1)) {
        const m = /^(.+?)\s+(\d+)\s+(\d+)\s+(\d+)\s*$/.exec(line);
        if (!m || Number(m[2]) <= 0) continue;
        out[m[1]] = { size: Number(m[2]), used: Number(m[3]), avail: Number(m[4]) };
    }
    return out;
}
function spaceShare(sp) {
    if (!sp || !(sp.size > 0)) return null;
    const used = Math.min(1, Math.max(0, 1 - sp.avail / sp.size));
    return { used: Math.round(used * 100) / 100, warn: used >= 0.9 };
}
const MAX_SUBDIRS = 500;
const SUBDIRS_SH = '[ -n "$1" ] && cd -- "$1" 2>/dev/null || exit 0; find -L . -mindepth 1 -maxdepth 1 -type d -printf "%f\\0" 2>/dev/null; exit 0';
function subdirsArgv(path) { return ["sh", "-c", SUBDIRS_SH, "sh", realPath(path)]; }
function parseSubdirs(text, base, hidden) {
    const names = String(text || "").split("\u0000").filter(n => n && n.indexOf("\ufffd") < 0 && (hidden || n.charAt(0) !== "."));
    const pre = base === "/" ? "/" : base + "/";
    return names.sort(_natural).slice(0, MAX_SUBDIRS).map(name => ({ path: pre + encode("/" + name).slice(1), name }));
}
function treeRows(top, open, kids) {
    const out = [];
    const walk = (row, depth) => {
        if (row.head) { out.push(row); return; }
        const isOpen = !!open[row.path];
        out.push(Object.assign({}, row, { depth, open: isOpen, loading: isOpen && !kids[row.path] }));
        if (isOpen && kids[row.path]) for (const k of kids[row.path]) walk(k, depth + 1);
    };
    for (const r of top) walk(r, 0);
    return out;
}
const _EJECT = { eject: ["gio", "mount", "-e"], fuse: ["fusermount3", "-u"], umount: ["umount"] };
function ejectArgv(d) {
    if (!d || !_EJECT[d.eject] || typeof d.path !== "string" || d.path.charAt(0) !== "/") return null;
    return ["timeout", "60"].concat(_EJECT[d.eject], [d.path]);
}
function inside(dir, root) { return dir === root || String(dir || "").indexOf(root + "/") === 0; }
function drives(text) {
    const seen = {}, groups = { drive: [], cloud: [], network: [] };
    for (const line of String(text || "").split("\n")) {
        const f = line.split(" ");
        if (f.length < 3) continue;
        const src = _unoctal(f[0]), path = _unoctal(f[1]), fs = f[2];
        if (seen[path]) continue;
        let kind = "";
        if (_CLOUD_FS[fs] && src.indexOf("sell-") === 0) kind = "cloud";
        else if (_NET_FS.indexOf(fs) >= 0) kind = "network";
        else if (src.indexOf("/dev/") === 0 && _DRIVE_ROOTS.some(r => path.indexOf(r) === 0 && path.length > r.length)) kind = "drive";
        if (!kind) continue;
        seen[path] = true;
        const eject = kind === "network" ? (fs.indexOf("fuse.") === 0 ? "fuse" : "umount") : kind === "drive" && path.indexOf("/mnt/") !== 0 ? "eject" : "";
        const d = { kind, name: kind === "cloud" ? _CLOUD_FS[fs] : path.slice(path.lastIndexOf("/") + 1), path, eject };
        if (kind === "cloud") d.account = fs === "fuse.gdrive" ? "gdrive" : "onedrive";
        groups[kind].push(d);
    }
    const byName = (a, b) => _natural(a.name, b.name);
    return groups.drive.sort(byName).concat(groups.cloud.sort(byName), groups.network.sort(byName));
}
function menuItems(e, pins, kindOf) {
    const exact = realPath(e.p) !== "";
    const out = e.b ? [] : e.d ? ["open", "tab"] : ["open"];
    if (e.d && !e.b && exact) out.push((pins || []).indexOf(e.p) >= 0 ? "unpin" : "pin");
    if (!e.d && !e.b && e.m && exact) out.push("with");
    for (const c of typeCommands(e, kindOf)) out.push(c.key);
    if (exact) out.push("copy");
    return out;
}
function writeItems(e) {
    if (!e) return [];
    const out = ["cut", "copyItem", "rename"];
    if (!e.d && !e.b && realPath(e.p) !== "") out.push("share");
    if (realPath(e.p) !== "") out.push("trash");
    return out;
}
const _EACH_MIME_SH = 'h=$1; shift; for m; do sh -c "$h" sh "$m"; done';
function handlersArgv(script, mime) {
    const m = String(mime || "");
    const chain = /^text\//.test(m) && m !== "text/plain" ? [m, "text/plain"] : [m];
    return ["sh", "-c", _EACH_MIME_SH, "sh", script].concat(chain);
}
function jump(cur, count, how, page) {
    if (count <= 0) return -1;
    const step = Math.max(1, Math.floor(page) || 0);
    const at = how === "home" ? 0 : how === "end" ? count - 1 : how === "pagedown" ? cur + step : how === "pageup" ? cur - step : cur;
    return Math.max(0, Math.min(count - 1, at));
}
const PREVIEW_BYTES = 4096;
const _TEXT_TYPES = /^(text\/|application\/(json|xml|javascript|x-shellscript|x-yaml|toml|x-desktop|x-ini|sql))/;
function previewKind(e) {
    if (!e || e.d || e.b || realPath(e.p) === "") return "none";
    const m = String(e.m || "");
    return /^image\//.test(m) ? "image" : _TEXT_TYPES.test(m) ? "text" : "none";
}
function headArgv(p) { return ["sh", "-c", 'exec head -c ' + PREVIEW_BYTES + ' -- "$1"', "sh", p]; }
function previewText(raw) {
    const s = String(raw || "");
    if (s.indexOf("\u0000") >= 0) return null;
    return s.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, "").replace(/\uFFFD+$/, "");
}
function parent(p) {
    const s = String(p || "");
    if (s === "/" || s.charAt(0) !== "/") return "";
    const i = s.lastIndexOf("/");
    return i > 0 ? s.slice(0, i) : "/";
}
function uri(p) { return "file://" + p; }
function _last(p) { return shown(String(p).split("/").pop()); }
const TRASH = "trash:///";
function _place(p) { return typeof p === "string" && (p.charAt(0) === "/" || p === TRASH); }
function title(p, home) {
    if (p === TRASH) return { kind: "trash", name: "" };
    if (p === "/") return { kind: "root", name: "/" };
    return { kind: p === home ? "home" : "dir", name: _last(p) };
}
function crumbs(p, home) {
    if (p === TRASH) return [{ kind: "trash", name: "", path: TRASH }];
    const inHome = home && home !== "/" && (p === home || p.indexOf(home + "/") === 0);
    const out = [inHome ? { kind: "home", name: _last(home), path: home } : { kind: "root", name: "/", path: "/" }];
    let at = out[0].path;
    const rest = p.slice(at.length).split("/").filter(Boolean);
    for (const seg of rest) {
        at = (at === "/" ? "" : at) + "/" + seg;
        out.push({ kind: "dir", name: shown(seg), path: at });
    }
    return out;
}

function tabs(p) { return { tabs: [{ id: 1, hist: [p], at: 0 }], current: 0, next: 2 }; }
function here(s, i) { const t = s.tabs[i === undefined ? s.current : i]; return t ? t.hist[t.at] : ""; }
function _with(s, i, t) { const list = s.tabs.slice(); list[i] = t; return Object.assign({}, s, { tabs: list }); }
function openTab(s, p) {
    const list = s.tabs.slice(), at = s.current + 1;
    list.splice(at, 0, { id: s.next, hist: [p], at: 0 });
    return { tabs: list, current: at, next: s.next + 1 };
}
function closeTab(s, i) {
    if (i < 0 || i >= s.tabs.length) return s;
    if (s.tabs.length === 1) return null;
    const list = s.tabs.filter((_, k) => k !== i);
    const current = i < s.current ? s.current - 1 : Math.min(s.current, list.length - 1);
    return Object.assign({}, s, { tabs: list, current });
}
function activate(s, i) { return i >= 0 && i < s.tabs.length && i !== s.current ? Object.assign({}, s, { current: i }) : s; }
function moveTab(s, from, to) {
    const n = s.tabs.length;
    if (from < 0 || from >= n || to < 0 || to >= n || from === to) return s;
    const list = s.tabs.slice(), id = s.tabs[s.current].id;
    list.splice(to, 0, list.splice(from, 1)[0]);
    return Object.assign({}, s, { tabs: list, current: list.findIndex(t => t.id === id) });
}
const MAX_TABS = 20;
const COLS = Object.freeze([360, 150, 180, 90]);
function _cols(v) { return Array.isArray(v) && v.length === 4 && v.every(n => typeof n === "number" && n >= 40 && n <= 4000) ? v.map(Math.round) : COLS.slice(); }
const VIEWS = { xl: { grid: true, cell: 224, icon: 160 }, large: { grid: true, cell: 128, icon: 64 }, medium: { grid: true, cell: 96, icon: 48 },
    small: { grid: true, cell: 72, icon: 24 }, list: { grid: true, wide: true, cell: 32, icon: 20 }, details: { grid: false, cell: 32, icon: 20 } };
const _SORT_LABELS = [["name", "Tên"], ["date", "Ngày sửa"], ["type", "Loại"], ["size", "Kích thước"]];
const GROUPS = Object.freeze(["none", "name", "date", "type", "size"]);
const _GROUP_LABELS = [["none", "Không nhóm"], ["name", "Nhóm theo tên"], ["date", "Nhóm theo ngày sửa"], ["type", "Nhóm theo loại"], ["size", "Nhóm theo kích thước"]];
function sortMenu(sort, group) {
    const r = (key, label, on) => ({ key, label, radio: true, check: on ? 1 : 0 });
    return _SORT_LABELS.map(([k, l]) => r("sort:" + k, l, sort.key === k)).concat([{ sep: true },
        r("dir:asc", "Tăng dần", !sort.desc), r("dir:desc", "Giảm dần", !!sort.desc), { sep: true }],
        _GROUP_LABELS.map(([k, l]) => r("group:" + k, l, (group || "none") === k)));
}
const _DATE_GROUPS = ["Hôm nay", "Hôm qua", "Đầu tuần này", "Tuần trước", "Đầu tháng này", "Tháng trước", "Đầu năm nay", "Lâu rồi"];
const _SIZE_GROUPS = [["Thư mục", -1], ["Trống", 0], ["Rất nhỏ", 16 * 1024], ["Nhỏ", 1024 * 1024], ["Vừa", 128 * 1024 * 1024], ["Lớn", 1024 * 1024 * 1024], ["Rất lớn", 4 * 1024 * 1024 * 1024], ["Khổng lồ", Infinity]];
const _NAME_GROUPS = ["0 – 9", "A – H", "I – P", "Q – Z", "Khác"];
function _dateEdges(now) {
    const day = 86400000, d = new Date(now);
    const today = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const week = new Date(d.getFullYear(), d.getMonth(), d.getDate() - (d.getDay() + 6) % 7).getTime();
    return [today, today - day, week, week - 7 * day, new Date(d.getFullYear(), d.getMonth(), 1).getTime(),
        new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime(), new Date(d.getFullYear(), 0, 1).getTime()];
}
function _groupIndex(e, key, o, edges) {
    if (key === "date") { const t = e.t || 0; const i = edges.findIndex(x => t >= x); return i < 0 ? _DATE_GROUPS.length - 1 : i; }
    if (key === "size") { if (e.d) return 0; const s = e.s || 0; return s === 0 ? 1 : _SIZE_GROUPS.findIndex((g, i) => i > 1 && s < g[1]); }
    const c = (o.fold ? o.fold(e.n || "") : e.n || "").charAt(0).toUpperCase();
    return c >= "0" && c <= "9" ? 0 : c >= "A" && c <= "H" ? 1 : c >= "I" && c <= "P" ? 2 : c >= "Q" && c <= "Z" ? 3 : 4;
}
function grouped(list, key, opts) {
    if (GROUPS.indexOf(key) <= 0) return list;
    const o = opts || {}, kinds = o.kinds || {};
    let label, order;
    if (key === "type") {
        label = e => e.d ? "Thư mục" : kinds[e.m] || e.m || "Không rõ";
        const names = Array.from(new Set(list.filter(e => !e.d).map(label))).sort((a, b) => a.localeCompare(b));
        order = e => e.d ? -1 : names.indexOf(label(e));
    } else {
        const edges = key === "date" ? _dateEdges(o.now || Date.now()) : null;
        const labels = key === "date" ? _DATE_GROUPS : key === "size" ? _SIZE_GROUPS.map(g => g[0]) : _NAME_GROUPS;
        order = e => _groupIndex(e, key, o, edges);
        label = e => labels[order(e)];
    }
    const sign = (o.desc === undefined ? key === "date" : !!o.desc) === (key === "date") ? 1 : -1;
    return list.map((e, i) => ({ e, i, k: order(e) })).sort((a, b) => (a.k - b.k) * sign || a.i - b.i)
        .map(x => Object.assign({}, x.e, { g: label(x.e) }));
}
function groupCounts(rows) { const out = {}; for (const e of rows) out[e.g] = (out[e.g] || 0) + 1; return out; }
const _VIEW_LABELS = [["xl", "Biểu tượng cực lớn"], ["large", "Biểu tượng lớn"], ["medium", "Biểu tượng vừa"], ["small", "Biểu tượng nhỏ"], ["list", "Danh sách"], ["details", "Chi tiết"]];
const _TOGGLES = [["preview", "Khung xem trước"], ["compact", "Xem gọn"], ["ext", "Đuôi tệp"], ["hidden", "Tệp ẩn"], ["check", "Đọc lại để kiểm sau khi chép"]];
function viewMenu(st) {
    return _VIEW_LABELS.map(([k, l]) => ({ key: "view:" + k, label: l, radio: true, check: st.view === k ? 1 : 0 }))
        .concat([{ sep: true }], _TOGGLES.map(([k, l]) => ({ key: "toggle:" + k, label: l, check: st[k] ? 1 : 0 })));
}
function applyMenu(st, key) {
    const [kind, v] = String(key).split(":");
    const out = Object.assign({}, st);
    if (kind === "view" && Object.prototype.hasOwnProperty.call(VIEWS, v)) out.view = v;
    else if (kind === "toggle" && _TOGGLES.some(t => t[0] === v)) out[v] = !st[v];
    else if (kind === "sort" && _SORT_LABELS.some(t => t[0] === v)) out.sort = { key: v, desc: st.sort.desc };
    else if (kind === "dir" && (v === "asc" || v === "desc")) out.sort = { key: st.sort.key, desc: v === "desc" };
    else if (kind === "group" && GROUPS.indexOf(v) >= 0) out.group = v;
    else return st;
    return out;
}
const NO_PICK = Object.freeze({ sel: [], anchor: -1 });
function pick(st, entries, i, how) {
    if (i < 0 || i >= entries.length) return st;
    const p = entries[i].p;
    const range = (a, b) => entries.slice(Math.min(a, b), Math.max(a, b) + 1).map(e => e.p);
    const ordered = list => { const on = new Set(list); return entries.map(e => e.p).filter(x => on.has(x)); };
    if (how === "toggle") return { sel: ordered(st.sel.indexOf(p) >= 0 ? st.sel.filter(x => x !== p) : st.sel.concat([p])), anchor: i };
    if ((how === "range" || how === "addrange") && st.anchor >= 0) {
        const r = range(st.anchor, i);
        return { sel: how === "range" ? r : ordered(st.sel.concat(r)), anchor: st.anchor };
    }
    return { sel: [p], anchor: i };
}
function boxPick(base, entries, indices, add) {
    const under = new Set(indices.filter(i => i >= 0 && i < entries.length).map(i => entries[i].p));
    const keep = add ? base.sel.filter(p => !under.has(p)) : [];
    const flip = add ? [...under].filter(p => base.sel.indexOf(p) < 0) : [...under];
    const on = new Set(keep.concat(flip));
    const sel = entries.map(e => e.p).filter(p => on.has(p));
    const first = entries.findIndex(e => under.has(e.p) && on.has(e.p));
    return { sel, anchor: first >= 0 ? first : add && sel.length ? base.anchor : -1 };
}
function boxPoints(box, cellW, cellH) {
    const axis = (start, len, cell) => {
        const n = Math.min(63, Math.ceil(len / Math.max(cell / 2, 1)));
        const out = [];
        for (let k = 0; k <= n; k++) out.push(n ? start + len * k / n : start);
        return n ? out : [start];
    };
    const out = [];
    for (const y of axis(box.y, box.h, cellH)) for (const x of axis(box.x, box.w, cellW)) out.push({ x, y });
    return out;
}
function pickAll(entries) { return { sel: entries.map(e => e.p), anchor: entries.length ? 0 : -1 }; }
function pickNone() { return { sel: [], anchor: -1 }; }
function pickInvert(st, entries) { return { sel: entries.map(e => e.p).filter(p => st.sel.indexOf(p) < 0), anchor: st.anchor }; }
function unpicked(argv) { return Array.isArray(argv) && argv.length ? ["env", "-u", "SELL_PICK", "-u", "SELL_PICK_OUT", "-u", "QT_FFMPEG_DECODING_HW_DEVICE_TYPES", "-u", "QT_FFMPEG_ENCODING_HW_DEVICE_TYPES", "--"].concat(argv) : null; }
function keepMarks(list, old) {
    const was = {};
    for (const e of old) if (e.c) was[e.p] = e;
    return list.map(e => was[e.p] ? Object.assign({}, e, { c: was[e.p].c, k: was[e.p].k }) : e);
}
function withMarks(list, marks) {
    const now = {};
    for (const m of marks) now[m.p] = m;
    const same = list.every(e => (e.c || "") === (now[e.p]?.c || "") && !!e.k === !!now[e.p]?.k);
    return same ? list : list.map(e => Object.assign({}, e, { c: now[e.p]?.c, k: now[e.p]?.k }));
}
const SETTLES = ["list", "error", "done", "link", "lstat", "cloudstate", "stamps"];
const FOLLOW_UPS = ["answer", "cancel"];
function lineId(line) {
    try { const o = JSON.parse(line); return o && typeof o === "object" ? o.id : undefined; } catch (e) { return undefined; }
}
function enqueue(queue, line, max) {
    const next = queue.concat([line]);
    let extra = next.filter(l => lineId(l) === undefined).length - max;
    return extra <= 0 ? next : next.filter(l => lineId(l) !== undefined || extra-- <= 0);
}
function waiting(list, line) {
    let o = null;
    try { o = JSON.parse(line); } catch (e) { return list; }
    if (o && FOLLOW_UPS.indexOf(o.op) >= 0) return list;
    const id = o && typeof o === "object" ? o.id : undefined;
    return id === undefined || list.indexOf(id) >= 0 ? list : list.concat([id]);
}
function settled(list, m) { return m && SETTLES.indexOf(m.ev) >= 0 ? list.filter(id => id !== m.id) : list; }
function keepShown(st, old, shown) {
    const on = new Set((shown || []).filter(e => e && e.p).map(e => e.p));
    const sel = st.sel.filter(p => on.has(p));
    const was = (old || [])[st.anchor];
    const anchor = was && was.p && on.has(was.p) ? shown.findIndex(e => e && e.p === was.p) : -1;
    return sel.length === st.sel.length && anchor === st.anchor ? st : { sel, anchor };
}
function pathAt(entries, i) { const e = i >= 0 ? entries[i] : null; return e && e.p || ""; }
function follow(entries, path, sel) {
    const at = p => p ? entries.findIndex(e => e && e.p === p) : -1;
    const here = at(path);
    if (here >= 0) return here;
    const on = new Set(sel || []);
    return entries.findIndex(e => e && e.p && on.has(e.p));
}
const MOVE_KEYS = [0x01000012, 0x01000013, 0x01000014, 0x01000015];
function isMoveKey(key) { return MOVE_KEYS.indexOf(key) >= 0; }
function picked(st, entries) { const on = new Set(st.sel); return entries.filter(e => on.has(e.p)); }
function statusLine(entries, st) {
    const list = picked(st, entries);
    return { count: entries.length, picked: list.length, bytes: list.reduce((n, e) => n + (e.d ? 0 : e.s || 0), 0) };
}
function joins(entries, on, i) {
    const at = k => k >= 0 && k < entries.length && !!on[entries[k].p];
    return at(i) ? { up: at(i - 1), down: at(i + 1) } : { up: false, down: false };
}
const _MIME_LANG = { vi: "vi", zh: "zh-Hans-CN" };
function _unxml(t) { return t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&"); }
function mimeComment(xml, lang) {
    const want = _MIME_LANG[lang] || "";
    let plain = "";
    const re = /<comment(?:\s+xml:lang="([^"]*)")?\s*>([^<]*)<\/comment>/g, text = String(xml || "");
    for (let m = re.exec(text); m; m = re.exec(text)) {
        if (want && m[1] === want) return _unxml(m[2].trim());
        if (!m[1] && !plain) plain = _unxml(m[2].trim());
    }
    return plain;
}
const _MIME_RE = /^[a-z0-9][a-z0-9.+-]*\/[A-Za-z0-9][A-Za-z0-9.+_-]*$/;
const _MIME_SH = 'IFS=:; for m; do printf "\\036%s\\n" "$m"; for d in "${XDG_DATA_HOME:-$HOME/.local/share}" ${XDG_DATA_DIRS:-/usr/local/share:/usr/share}; do [ -f "$d/mime/$m.xml" ] && { cat -- "$d/mime/$m.xml"; break; }; done; done; exit 0';
function mimeFilesArgv(mimes) {
    const list = [];
    for (const m of mimes || []) if (_MIME_RE.test(m) && m.indexOf("..") < 0 && list.indexOf(m) < 0) list.push(m);
    return ["sh", "-c", _MIME_SH, "sh"].concat(list);
}
function parseMimeFiles(text, lang) {
    const out = {};
    for (const part of String(text || "").split("\u001e").slice(1)) {
        const nl = part.indexOf("\n");
        const m = nl < 0 ? part : part.slice(0, nl);
        if (_MIME_RE.test(m)) out[m] = mimeComment(nl < 0 ? "" : part.slice(nl + 1), lang);
    }
    return out;
}
function inDirArgv(dir, argv) { return ["sh", "-c", 'cd -- "$1" || exit 1; shift; exec "$@"', "sh", dir].concat(argv); }
function moreMenu(count, pickedCount) {
    const picks = count ? [{ key: "pick:all", label: "Chọn tất cả", check: -1 }, { key: "pick:none", label: "Bỏ chọn", check: -1, dim: !pickedCount },
        { key: "pick:invert", label: "Đảo vùng chọn", check: -1 }, { sep: true }] : [];
    return picks.concat([{ key: "terminal", label: "Mở terminal ở đây", check: -1 }, { key: "copydir", label: "Chép đường dẫn thư mục", check: -1 }]);
}
function folderMenu(o) {
    const row = (key, label, extra) => Object.assign({ key, label, check: -1 }, extra);
    const look = [row("menu:sort", "Sắp xếp", { more: true }), row("menu:view", "Xem", { more: true }), row("reload", "Tải lại")];
    if (o.bad) return look;
    return [row("new:folder", "Thư mục mới"), row("new:file", "Tài liệu văn bản mới"), row("paste", "Dán"), row("undo", "Hoàn tác", { dim: !o.undo }), { sep: true }]
        .concat(look, [{ sep: true }], moreMenu(o.count, o.picked));
}
function trashMenu(chosen, all) {
    const row = (key, label, dim) => ({ key: "trash:" + key, label, check: -1, dim: !!dim });
    return [row("open", "Mở", chosen.length !== 1 || chosen[0].d), row("restore", "Khôi phục", !chosen.length), row("purge", "Xoá hẳn", !chosen.length),
        { sep: true }, row("all", "Chọn tất cả", !all), { key: "reload", label: "Tải lại", check: -1 }];
}
function placeMenu(place) {
    const row = (key, label) => ({ key: "place:" + key, label, check: -1 });
    const out = [row("open", "Mở"), row("tab", "Mở trong tab mới")];
    if (!place || place.dev || place.path === TRASH) return out;
    if (realPath(place.path) !== "") out.push(row("copy", "Chép đường dẫn"));
    if (place.pin) out.push(row("unpin", "Bỏ ghim khỏi thanh bên"));
    if (ejectArgv(place)) out.push(row("eject", "Tháo ổ"));
    return out;
}
function menuPos(at, size, room, gap) { return Math.max(gap, Math.min(at, room - size - gap)); }
function displayName(e, ext) {
    const n = String(e.n || "");
    if (ext || e.d) return n;
    const dot = n.lastIndexOf(".");
    return dot > 0 ? n.slice(0, dot) : n;
}
const _SORT_KEYS = ["name", "date", "size", "type"];
function saveState(s, prefs) {
    return JSON.stringify({ v: 1, tabs: s.tabs.map((_, i) => here(s, i)), current: s.current,
        grid: VIEWS[prefs.view] ? VIEWS[prefs.view].grid : !!prefs.grid, view: VIEWS[prefs.view] ? prefs.view : undefined,
        ext: prefs.ext !== false, compact: !!prefs.compact, cols: _cols(prefs.cols), hidden: !!prefs.hidden, preview: !!prefs.preview, check: !!prefs.check, card: prefs.card !== false, group: GROUPS.indexOf(prefs.group) > 0 ? prefs.group : undefined, pins: _pins(prefs.pins), sort: { key: prefs.sort.key, desc: !!prefs.sort.desc } }) + "\n";
}
function showList(text) {
    let l = null;
    try { l = JSON.parse(text); } catch (e) { l = null; }
    return Array.isArray(l) ? l.filter(p => typeof p === "string" && p.charAt(0) === "/").slice(0, 10000) : [];
}

function loadState(text, home, given) {
    const wanted = (Array.isArray(given) ? given : given ? [given] : []).filter(_place).slice(0, MAX_TABS);
    let o = null;
    try { o = JSON.parse(text); } catch (e) { o = null; }
    if (!o || typeof o !== "object" || Array.isArray(o) || o.v !== 1) o = {};
    const sort = o.sort && _SORT_KEYS.indexOf(o.sort.key) >= 0 ? { key: o.sort.key, desc: o.sort.desc === true } : { key: "name", desc: false };
    const view = VIEWS[o.view] && Object.prototype.hasOwnProperty.call(VIEWS, o.view) ? o.view : o.grid === false ? "details" : "large";
    const out = { tabSet: wanted.length > 1 ? { tabs: wanted.map((p, i) => ({ id: i + 1, hist: [p], at: 0 })), current: 0, next: wanted.length + 1 } : tabs(wanted[0] || home), grid: VIEWS[view].grid, view, ext: o.ext !== false, compact: o.compact === true, cols: _cols(o.cols), hidden: o.hidden === true, preview: o.preview === true, check: o.check === true, card: o.card !== false, group: GROUPS.indexOf(o.group) > 0 ? o.group : "none", pins: _pins(o.pins), sort };
    const paths = (Array.isArray(o.tabs) ? o.tabs : []).filter(_place).slice(0, MAX_TABS);
    if (wanted.length || !paths.length) return out;
    const at = Number.isInteger(o.current) && o.current >= 0 && o.current < paths.length && o.tabs.length === paths.length ? o.current : 0;
    out.tabSet = { tabs: paths.map((p, i) => ({ id: i + 1, hist: [p], at: 0 })), current: at, next: paths.length + 1 };
    return out;
}

function go(s, p) {
    const t = s.tabs[s.current];
    if (!p || t.hist[t.at] === p) return s;
    const hist = t.hist.slice(0, t.at + 1).concat([p]).slice(-HISTORY);
    return _with(s, s.current, Object.assign({}, t, { hist, at: hist.length - 1 }));
}
function canBack(s) { return s.tabs[s.current].at > 0; }
function canForward(s) { const t = s.tabs[s.current]; return t.at < t.hist.length - 1; }
function _step(s, d) { const t = s.tabs[s.current]; return _with(s, s.current, Object.assign({}, t, { at: t.at + d })); }
function back(s) { return canBack(s) ? _step(s, -1) : s; }
function forward(s) { return canForward(s) ? _step(s, 1) : s; }
function up(s) { const p = parent(here(s)); return p ? go(s, p) : s; }

const _BY = { name: (a, b) => a.o - b.o, date: (a, b) => (a.t || 0) - (b.t || 0), size: (a, b) => (a.s || 0) - (b.s || 0),
    type: (a, b) => String(a.m || "") < String(b.m || "") ? -1 : String(a.m || "") > String(b.m || "") ? 1 : 0 };
function visible(entries, query, hidden, fold, sort) {
    const q = fold(String(query || "")).trim();
    const list = (entries || []).filter(e => (hidden || !e.h) && (!q || fold(e.n).indexOf(q) >= 0));
    const by = _BY[sort && sort.key] || _BY.name, k = sort && sort.desc ? -1 : 1;
    const cmp = (a, b) => k * by(a, b) || a.o - b.o;
    return list.filter(e => e.d).sort(cmp).concat(list.filter(e => !e.d).sort(cmp));
}
function nextSort(cur, key) {
    if (cur && cur.key === key) return { key, desc: !cur.desc };
    return { key, desc: key === "date" || key === "size" };
}

function listLine(id, dir) { return JSON.stringify({ id, op: "list", dir }); }
function watchLine(dirs) { return JSON.stringify({ op: "watch", dirs }); }
const THUMB_GUESS = 60;
function thumbStamp(e) { return e ? e.t + ":" + e.s : ""; }
function thumbRange(entries, first, last, made) {
    const all = entries || [], got = made || {}, end = all.length - 1;
    let a = first, b = last;
    if (a < 0 && b < 0) { a = 0; b = Math.min(end, THUMBS - 1); }
    else if (a < 0) a = Math.max(0, b - THUMB_GUESS);
    else if (b < a) b = Math.min(end, a + THUMB_GUESS);
    const page = b - a + 1, order = [];
    for (let i = a; i <= Math.min(b, end); i++) order.push(i);
    for (let i = b + 1; i <= Math.min(end, b + page); i++) order.push(i);
    for (let i = a - 1; i >= Math.max(0, a - page); i--) order.push(i);
    const out = [];
    for (const i of order) {
        const e = all[i];
        if (e && e.p && !e.d && e.m && got[e.p] !== thumbStamp(e)) out.push(e);
        if (out.length >= THUMBS) break;
    }
    return out;
}
function thumbsLine(entries) {
    const want = (entries || []).filter(e => !e.d && e.m).slice(0, THUMBS);
    return JSON.stringify({ op: "thumbs", src: want.map(e => e.p), mimes: want.map(e => e.m) });
}
function parse(line) {
    try { const o = JSON.parse(line); return o && typeof o === "object" && typeof o.ev === "string" ? o : null; } catch (e) { return null; }
}

const HELPER_SH = 'out=$(bash "$1") || { printf "%s\\n" "$out" 1>&2; [ -x "$2" ] || exit 4; }; exec "$2"';
function helperArgv(repo, bindir) { return ["sh", "-c", HELPER_SH, "sh", repo + "/scripts/files-build.sh", bindir + "/sell-files"]; }
function binDir(env, home) { const d = String(env || ""); return d.charAt(0) === "/" ? d : home + "/.local/bin"; }

const PLACE_KEYS = ["DESKTOP", "DOCUMENTS", "DOWNLOAD", "PICTURES", "MUSIC", "VIDEOS", "TEMPLATES", "PUBLICSHARE"];
const SIDEBAR_KEYS = PLACE_KEYS.slice(0, 6);
const PLACES_SH = 'for k in ' + PLACE_KEYS.join(" ") + '; do d=$(xdg-user-dir "$k" 2>/dev/null) && [ -d "$d" ] && printf "%s\\t%s\\n" "$k" "$d"; done; exit 0';
function placesArgv() { return ["sh", "-c", PLACES_SH]; }
function places(text, home) {
    const got = {};
    for (const line of String(text || "").split("\n")) {
        const i = line.indexOf("\t"), k = line.slice(0, i), p = encode(line.slice(i + 1));
        if (i > 0 && PLACE_KEYS.indexOf(k) >= 0 && p && p !== home) got[k] = p;
    }
    return PLACE_KEYS.filter(k => got[k]).map(k => ({ key: k, path: got[k] }));
}

const _PLACE_ICONS = { DESKTOP: "user-desktop", DOCUMENTS: "folder-documents", DOWNLOAD: "folder-download", PICTURES: "folder-pictures", MUSIC: "folder-music", VIDEOS: "folder-videos", TEMPLATES: "folder-templates", PUBLICSHARE: "folder-publicshare" };
function specials(home, list) {
    const out = {};
    out[home] = "user-home";
    out["/"] = "drive-harddisk";
    for (const p of list || []) if (_PLACE_ICONS[p.key]) out[p.path] = _PLACE_ICONS[p.key];
    return out;
}
const _GENERIC = [[/^(image|audio|video|text|font)\//, m => m.split("/")[0] + "-x-generic"],
    [/(opendocument\.text|msword|wordprocessingml|rtf)/, () => "x-office-document"],
    [/(opendocument\.spreadsheet|ms-excel|spreadsheetml)/, () => "x-office-spreadsheet"],
    [/(opendocument\.presentation|ms-powerpoint|presentationml)/, () => "x-office-presentation"],
    [/(zip|tar|compressed|x-7z|rar|xz|bzip|gzip|zstd|archive)/, () => "package-x-generic"],
    [/(executable|sharedlib|x-sh$|shellscript)/, () => "application-x-executable"]];
function iconNames(e, special) {
    if (e.d) return special && special[e.p] ? [special[e.p], "folder"] : ["folder"];
    const out = e.b ? ["emblem-unreadable"] : [];
    const m = String(e.m || "");
    if (m) {
        out.push(m.replace("/", "-"));
        const g = _GENERIC.find(([re]) => re.test(m));
        if (g) out.push(g[1](m));
    }
    out.push("text-x-generic");
    return out;
}

const _ICONS = [[/^image\//, "image"], [/^video\//, "movie"], [/^audio\//, "music_note"], [/^application\/pdf$/, "picture_as_pdf"],
    [/(zip|tar|compressed|x-7z|rar|xz|bzip|gzip|zstd)/, "folder_zip"], [/^text\//, "description"]];
function icon(e) {
    if (e.d) return "folder";
    if (e.b) return "link_off";
    for (const [re, name] of _ICONS) if (re.test(e.m || "")) return name;
    return "draft";
}

if (typeof module !== "undefined") module.exports = { TRASH, trashMenu, keepMarks, withMarks, HISTORY, THUMBS, encode, shown, parent, uri, title, crumbs, tabs, here, openTab, closeTab, activate, moveTab, go, canBack, canForward, back, forward, up, visible, listLine, watchLine, thumbsLine, parse, helperArgv, binDir, handlersArgv, jump, PREVIEW_BYTES, previewKind, headArgv, previewText, realPath, menuItems, nextSort, saveState, showList, loadState, MAX_TABS, typeCommands, writeItems, tipRows, imageMetaArgv, parseImageMeta, MAX_PINS, togglePin, pinName, mountsArgv, drives, ejectArgv, inside, natural: _natural, spaceArgv, parseSpace, spaceShare, MAX_SUBDIRS, subdirsArgv, parseSubdirs, treeRows, COLS, VIEWS, GROUPS, grouped, groupCounts, displayName, sortMenu, viewMenu, applyMenu, NO_PICK, unpicked, thumbStamp, enqueue, thumbRange, pathAt, lineId, waiting, settled, keepShown, follow, isMoveKey, pick, pickAll, pickNone, pickInvert, picked, statusLine, boxPick, boxPoints, joins, mimeComment, mimeFilesArgv, parseMimeFiles, inDirArgv, moreMenu, folderMenu, placeMenu, menuPos, icon, specials, iconNames, SIDEBAR_KEYS, PLACE_KEYS, placesArgv, places };
