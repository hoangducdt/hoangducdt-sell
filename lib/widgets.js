// Desktop widgets: free-placed per screen, edited in an overlay.

const CATEGORIES = [
    { id: "time", label: "Thời gian & chữ", icon: "schedule" },
    { id: "media", label: "Media", icon: "music_note" },
    { id: "system", label: "Hệ thống", icon: "memory" },
    { id: "info", label: "Thông tin", icon: "info" },
    { id: "deco", label: "Trang trí & lối tắt", icon: "interests" }
];

// w/h: default size; interactive: receives input (others are click-through).
// schema: editable options → the editor renders them generically.
//   toggle · choice {choices:[{value,label}]} · multi {choices} · text · slider {from,to,step}
//   `source: "ifaces"` = choices filled at runtime (network interfaces).
const C = (v, l) => ({ value: v, label: l });
const CARD = { key: "card", label: "Nền thẻ", kind: "toggle" };
const ALIGN = { key: "align", label: "Căn", kind: "choice", choices: [C("left", "Trái"), C("center", "Giữa"), C("right", "Phải")] };
const TYPES = {
    clock: { label: "Đồng hồ", icon: "schedule", category: "time", w: 420, h: 200,
        options: { style: "big", showDate: true, seconds: false, dateFormat: "dddd, dd MMMM", align: "left" },
        schema: [
            { key: "style", label: "Kiểu", kind: "choice", choices: [C("big", "Lớn"), C("minimal", "Mảnh"), C("stacked", "Xếp chồng"), C("digital", "LCD"), C("rolling", "Số lăn")] },
            ALIGN,
            { key: "seconds", label: "Hiện giây", kind: "toggle" },
            { key: "showDate", label: "Hiện ngày", kind: "toggle" },
            { key: "dateFormat", label: "Định dạng ngày", kind: "text" }] },
    calendar: { label: "Lịch", icon: "calendar_month", category: "time", w: 300, h: 300,
        options: { card: true, nav: true, otherMonths: true, weekdays: true },
        schema: [CARD, { key: "nav", label: "Nút chuyển tháng", kind: "toggle" }, { key: "weekdays", label: "Tên thứ", kind: "toggle" }, { key: "otherMonths", label: "Ngày tháng khác", kind: "toggle" }] },
    text: { label: "Chữ", icon: "title", category: "time", w: 360, h: 90,
        options: { text: "Don't work hard — work smart!", size: 28, align: "left", card: false },
        schema: [{ key: "text", label: "Nội dung", kind: "text" }, { key: "size", label: "Cỡ chữ", kind: "slider", from: 12, to: 120, step: 2 },
                 ALIGN, CARD] },
    timer: { label: "Hẹn giờ", icon: "timer", category: "time", w: 260, h: 150, interactive: true,
        options: { presets: "5, 10, 25", card: true },
        schema: [{ key: "presets", label: "Mốc (phút)", kind: "text" }, CARD] },
    notes: { label: "Ghi chú", icon: "sticky_note_2", category: "time", w: 320, h: 240, interactive: true,
        options: { size: 14, card: true },
        schema: [{ key: "size", label: "Cỡ chữ", kind: "slider", from: 10, to: 32, step: 1 }, CARD] },
    media: { label: "Nhạc", icon: "album", category: "media", w: 440, h: 170, interactive: true,
        options: { card: true }, schema: [CARD] },
    lyrics: { label: "Lời bài hát", icon: "lyrics", category: "media", w: 520, h: 220,
        options: { size: 22, card: false },
        schema: [{ key: "size", label: "Cỡ chữ", kind: "slider", from: 12, to: 48, step: 1 }, CARD] },
    visualiser: { label: "Visualiser", icon: "graphic_eq", category: "media", w: 900, h: 220,
        options: { style: "bars" },
        schema: [{ key: "style", label: "Kiểu", kind: "choice", choices: [C("bars", "Cột"), C("centered", "Đối xứng"), C("wave", "Sóng")] }] },
    usage: { label: "Tài nguyên", icon: "monitoring", category: "system", w: 420, h: 160,
        options: { rows: null, metrics: ["cpu", "gpu", "ram"], layout: "rings", looks: {}, disk: "/", iface: "auto", card: true },
        schema: [
            { key: "rows", label: "Tài nguyên & vị trí", kind: "rows", choices: [C("cpu", "CPU"), C("temp", "Nhiệt độ CPU"), C("gpu", "GPU"), C("gputemp", "Nhiệt độ GPU"), C("vram", "VRAM"), C("ram", "RAM"), C("swap", "Swap"), C("disk", "Ổ đĩa"), C("hw", "Cảm biến"), C("net", "Mạng (đồ thị)")] },
            { key: "layout", label: "Dạng mặc định", kind: "choice", choices: [C("rings", "Vòng"), C("gauge", "Đồng hồ kim"), C("graph", "Biểu đồ"), C("bars", "Thanh"), C("text", "Số"), C("table", "Bảng")] },
            { key: "iface", label: "Card mạng", kind: "choice", source: "ifaces" },
            CARD] },
    weather: { label: "Thời tiết", icon: "partly_cloudy_day", category: "info", w: 360, h: 130,
        options: { place: true, feels: true, label: true, details: true, card: false },
        schema: [{ key: "place", label: "Tên nơi", kind: "toggle" }, { key: "label", label: "Mô tả trời", kind: "toggle" }, { key: "feels", label: "Cảm giác như", kind: "toggle" },
                 { key: "details", label: "Cao / thấp & độ ẩm", kind: "toggle" }, CARD] },
    image: { label: "Ảnh", icon: "image", category: "info", w: 300, h: 300,
        options: { path: "", radius: 16 },
        schema: [{ key: "path", label: "Đường dẫn ảnh", kind: "text" }, { key: "radius", label: "Bo góc", kind: "slider", from: 0, to: 150, step: 2 }] },
    user: { label: "Người dùng", icon: "account_circle", category: "info", w: 340, h: 110,
        options: { greeting: true, avatar: true, card: true },
        schema: [{ key: "avatar", label: "Ảnh đại diện", kind: "toggle" }, { key: "greeting", label: "Lời chào", kind: "toggle" }, CARD] },
    // 6.73.1: an icon + a short text; a sticker (an emoji or a picture, tilted); a button running a command
    label: { label: "Nhãn", icon: "label", category: "deco", w: 220, h: 56,
        options: { text: "Focus", icon: "work", size: 22, align: "left", pill: true },
        schema: [{ key: "text", label: "Nội dung", kind: "text" }, { key: "icon", label: "Biểu tượng (tên Material Symbols)", kind: "text" },
                 { key: "size", label: "Cỡ chữ", kind: "slider", from: 12, to: 72, step: 1 }, ALIGN, { key: "pill", label: "Nền bo tròn", kind: "toggle" }] },
    sticker: { label: "Sticker", icon: "add_reaction", category: "deco", w: 160, h: 160,
        options: { emoji: "🌸", path: "", tilt: -8, shadow: true },
        schema: [{ key: "emoji", label: "Emoji / chữ", kind: "text" }, { key: "path", label: "Ảnh (thay emoji)", kind: "text" },
                 { key: "tilt", label: "Nghiêng (độ)", kind: "slider", from: -45, to: 45, step: 1 }, { key: "shadow", label: "Đổ bóng", kind: "toggle" }] },
    button: { label: "Nút", icon: "smart_button", category: "deco", w: 120, h: 120, interactive: true,
        options: { icon: "terminal", text: "Terminal", command: "", card: true },
        schema: [{ key: "icon", label: "Biểu tượng (tên Material Symbols)", kind: "text" }, { key: "text", label: "Nhãn", kind: "text" },
                 { key: "command", label: "Lệnh khi bấm", kind: "text" }, CARD] },
    // 6.73.2: a quote of the day / hour (built in or the user's own list); time since boot
    quote: { label: "Trích dẫn", icon: "format_quote", category: "time", w: 460, h: 150,
        options: { list: "builtin", custom: "", every: "day", size: 20, author: true, card: true },
        schema: [{ key: "list", label: "Nguồn", kind: "choice", choices: [C("builtin", "Có sẵn"), C("custom", "Của tôi")] },
                 { key: "custom", label: "Danh sách của tôi (ngăn bằng |, tác giả sau —)", kind: "text" },
                 { key: "every", label: "Đổi câu", kind: "choice", choices: [C("day", "Mỗi ngày"), C("hour", "Mỗi giờ")] },
                 { key: "size", label: "Cỡ chữ", kind: "slider", from: 12, to: 48, step: 1 }, { key: "author", label: "Hiện tác giả", kind: "toggle" }, CARD] },
    uptime: { label: "Thời gian chạy", icon: "timelapse", category: "system", w: 300, h: 110,
        options: { boot: true, card: true },
        schema: [{ key: "boot", label: "Giờ khởi động", kind: "toggle" }, CARD] },
    // 6.73.3: the newest items of an RSS / Atom feed (click opens one)
    rss: { label: "Tin RSS", icon: "rss_feed", category: "info", w: 380, h: 240, interactive: true,
        options: { url: "", count: 6, size: 14, card: true },
        schema: [{ key: "url", label: "Địa chỉ nguồn (RSS / Atom)", kind: "text" }, { key: "count", label: "Số tin", kind: "slider", from: 1, to: 20, step: 1 },
                 { key: "size", label: "Cỡ chữ", kind: "slider", from: 10, to: 24, step: 1 }, CARD] },
    // 6.73.4: air quality at the weather city (Open-Meteo)
    aqi: { label: "Chất lượng không khí", icon: "air", category: "info", w: 320, h: 120,
        options: { scale: "us", place: true, pm: true, card: true },
        schema: [{ key: "scale", label: "Thang đo", kind: "choice", choices: [C("us", "US AQI"), C("eu", "European AQI")] },
                 { key: "place", label: "Tên nơi", kind: "toggle" }, { key: "pm", label: "Bụi mịn PM2.5 / PM10", kind: "toggle" }, CARD] },
    // 6.73.5: an OpenStreetMap map around a point (the weather city unless one is given); click opens it
    map: { label: "Bản đồ", icon: "map", category: "info", w: 360, h: 260, interactive: true,
        options: { place: "", zoom: 12, marker: true, dim: true, radius: 16 },
        schema: [{ key: "place", label: "Toạ độ (vĩ độ, kinh độ; trống = thành phố thời tiết)", kind: "text" },
                 { key: "zoom", label: "Thu phóng", kind: "slider", from: 3, to: 17, step: 1 },
                 { key: "marker", label: "Ghim vị trí", kind: "toggle" }, { key: "dim", label: "Tối đi khi giao diện tối", kind: "toggle" },
                 { key: "radius", label: "Bo góc", kind: "slider", from: 0, to: 120, step: 2 }] },
    // 6.109: a grid of shortcuts — apps, links, folders, commands (lib/shortcuts.js; "items": one per line)
    shortcuts: { label: "Lối tắt", icon: "apps", category: "deco", w: 360, h: 120, interactive: true,
        options: { items: "firefox\n~/Downloads\nTerminal | $ kitty", columns: 4, labels: true, card: true },
        schema: [{ key: "items", label: "Mỗi dòng một ô: [nhãn |] app, https://…, ~/thư mục hoặc $ lệnh", kind: "lines" },
                 { key: "columns", label: "Số cột", kind: "slider", from: 1, to: 8, step: 1 },
                 { key: "labels", label: "Hiện nhãn", kind: "toggle" }, CARD] },
    // 6.129: Folder View — a folder's items as icons (lib/folderview.js; "folder" blank = the Desktop folder)
    folder: { label: "Thư mục", icon: "folder_open", category: "deco", w: 480, h: 320, interactive: true,
        options: { folder: "", columns: 5, labels: true, hidden: false, sort: "name", card: false },
        schema: [{ key: "folder", label: "Thư mục (trống = thư mục Desktop)", kind: "text" },
                 { key: "columns", label: "Số cột", kind: "slider", from: 1, to: 10, step: 1 },
                 { key: "labels", label: "Hiện nhãn", kind: "toggle" }, { key: "hidden", label: "Hiện tệp ẩn", kind: "toggle" },
                 { key: "sort", label: "Sắp xếp", kind: "choice", choices: [C("name", "Tên"), C("time", "Mới sửa"), C("type", "Loại")] },
                 CARD] }
};

// 6.73.1: what a button widget runs (its own text, through sh like a terminal line); blank = nothing
function buttonArgv(cmd) {
    const c = String(cmd == null ? "" : cmd).trim();
    return c ? ["sh", "-c", c] : null;
}

function opt(w, key) {
    const o = (w && w.options) || {};
    if (key in o) return o[key];
    const t = TYPES[w && w.type];
    return t ? t.options[key] : undefined;
}

// Multi-select toggle: result follows the order of `choices`; the last item can't be removed.
function toggleMulti(cur, value, choices) {
    const set = new Set(cur || []);
    if (set.has(value)) { if (set.size > 1) set.delete(value); } else set.add(value);
    return choices.filter(c => set.has(c));
}

// Usage widget layout: rows of cell ids — "cpu", "gpu", "vram", "ram", "net" (a graph) and
// "disk:<mount>" (any number of disks). Each cell has its own look (options.looks[id]).
const METRICS = ["cpu", "temp", "gpu", "gputemp", "vram", "ram", "swap", "disk", "net"];
// "hw:<chip>[@<device>]/<temp|fan|in>N": an hwmon sensor (6.61; the same pattern as lib/sysinfo.js isHw)
const _HW = /^hw:[^/@]+(@[^/]+)?\/(temp|fan|in)\d+$/;
function _cellOk(m) { return typeof m === "string" && (METRICS.indexOf(m) >= 0 && m !== "disk" || /^disk:\//.test(m) || _HW.test(m)); }
// 6.61.1: the first sensor of SysInfo's list (lib/sysinfo.js hwSensors) not in the rows yet; "" = none
function freeSensor(rows, list) {
    const shown = [].concat.apply([], (_arr(rows) || []).map(r => _arr(r) || []));
    const s = (_arr(list) || []).find(x => shown.indexOf(x.id) < 0);
    return s ? s.id : "";
}
// QML passes lists through `var` properties as array-likes that fail Array.isArray.
function _arr(x) {
    if (Array.isArray(x)) return x;
    if (x && typeof x === "object" && typeof x.length === "number") return Array.prototype.slice.call(x);
    return null;
}
function _cleanRows(rows, disk) {
    const seen = {};
    const out = [];
    for (const r of _arr(rows) || []) {
        const row = (_arr(r) || []).map(m => m === "disk" ? "disk:" + (disk || "/") : m)
            .filter(m => _cellOk(m) && !seen[m] && (seen[m] = true));
        if (row.length) out.push(row);
    }
    return out.length ? out : [["cpu"]];
}
// Raw widget options → rows (explicit rows, else migrated from the old flat `metrics` list).
function usageRows(o) {
    const opt = o || {};
    if (_arr(opt.rows)) return _cleanRows(opt.rows, opt.disk);
    const flat = _arr(opt.metrics) || ["cpu", "gpu", "ram"];
    // (an old "temp" metric only showed the temperature under the CPU — the CPU cell does that now)
    const main = flat.filter(m => m !== "net" && m !== "temp");
    return _cleanRows([main].concat(flat.indexOf("net") >= 0 ? [["net"]] : []), opt.disk);
}
// The look of one cell (options.looks[id], else the widget's `layout`)
// 6.117: the looks a cell can have (an unknown one — an old or hand-written config — is the widget's
// default `layout`, else rings); the ones that grow with the box
const LOOKS = ["rings", "gauge", "graph", "bars", "text", "table"];
const GROWS = ["rings", "gauge", "graph"];
// Does a usage-widget row take a share of the spare height? Rings and the network graph grow with
// the box; a row of bars or numbers keeps its own height (stretched, its rows drifted apart with empty
// space between them — user report 2026-12-06).
function rowGrows(row, o) {
    return (row || []).some(id => id === "net" || GROWS.indexOf(lookOf(o, id)) >= 0);
}
function lookOf(o, id) {
    const l = o && o.looks && o.looks[id];
    if (LOOKS.indexOf(l) >= 0) return l;
    const d = o && o.layout;
    return LOOKS.indexOf(d) >= 0 ? d : "rings";
}
// 6.117.1: the gauge look — a 240° arc open at the bottom (degrees clockwise from 3 o'clock, as
// QtQuick.Shapes' PathAngleArc), and where its needle points for a 0..1 value
const GAUGE = { start: 150, sweep: 240 };
function gaugeAngle(v) {
    const x = Number(v);
    const c = isFinite(x) ? Math.max(0, Math.min(1, x)) : 0;
    return GAUGE.start + GAUGE.sweep * c;
}
// Replace a cell (e.g. a disk cell picking another mount), unless the new one is already shown
function setCell(rows, id, next) {
    const r = _cleanRows(rows).map(x => x.slice());
    if (!_cellOk(next) || r.some(x => x.indexOf(next) >= 0)) return r;
    return r.map(x => x.map(m => m === id ? next : m));
}
// Drag and drop: put `id` in row `row` at `index`; row === rows.length makes a new last row
function moveCell(rows, id, row, index) {
    const r = _cleanRows(rows).map(x => x.slice());
    const i = r.findIndex(x => x.indexOf(id) >= 0);
    if (i < 0) return r;
    const k = r[i].indexOf(id);
    r[i].splice(k, 1);
    if (row >= r.length) r.push([id]);
    else {
        const at = Math.max(0, Math.min(r[row].length, row === i && index > k ? index - 1 : index));
        r[row].splice(at, 0, id);
    }
    return _cleanRows(r);
}
// `findmnt -rn --real -o TARGET,SOURCE,FSTYPE,LABEL` → data disks: one per device (its shortest
// mount), no boot partitions
function parseMounts(text) {
    const byDev = {};
    for (const line of String(text).split("\n")) {
        const f = line.split(" ");
        if (f.length < 3 || !f[0]) continue;
        const path = f[0].replace(/\\x20/g, " "), dev = f[1].replace(/\[.*$/, ""), label = (f[3] || "").replace(/\\x20/g, " ");
        if (/^\/(boot|efi)(\/|$)/.test(path)) continue;
        if (!byDev[dev] || path.length < byDev[dev].path.length) byDev[dev] = { path, label };
    }
    return Object.keys(byDev).map(k => byDev[k]).sort((a, b) => a.path.localeCompare(b.path));
}
function toggleMetric(rows, id) {
    const r = _cleanRows(rows).map(x => x.slice());
    const i = r.findIndex(x => x.indexOf(id) >= 0);
    if (i >= 0) {
        if (r.length === 1 && r[0].length === 1) return r;      // keep at least one
        r[i] = r[i].filter(m => m !== id);
        return _cleanRows(r);
    }
    if (id === "net") return r.concat([["net"]]);
    const j = r.findIndex(x => x.indexOf("net") < 0);
    if (j < 0) return r.concat([[id]]);
    r[j].push(id);
    return r;
}
function moveMetric(rows, id, dir) {
    const r = _cleanRows(rows).map(x => x.slice());
    const i = r.findIndex(x => x.indexOf(id) >= 0);
    if (i < 0) return r;
    const k = r[i].indexOf(id);
    if (dir === "left" || dir === "right") {
        const j = k + (dir === "left" ? -1 : 1);
        if (j < 0 || j >= r[i].length) return r;
        [r[i][k], r[i][j]] = [r[i][j], r[i][k]];
        return r;
    }
    const alone = r[i].length === 1;
    const t = i + (dir === "up" ? -1 : 1);
    if (t < 0 || t >= r.length) {
        if (alone) return r;
        r[i].splice(k, 1);
        return dir === "up" ? [[id]].concat(r) : r.concat([[id]]);
    }
    r[i].splice(k, 1);
    r[t].push(id);
    return _cleanRows(r);
}

// Options panel goes to the screen edge away from the widget so it never covers it.
function panelSide(r, W) { return r.x + r.w / 2 > W / 2 ? "left" : "right"; }

const MIN = 48;

// Visualiser widgets live in a screen corner: the rect moves to the nearest one (top under the
// bar: `top` = the top inset). The bars grow out of the corner's edge (lib user flips them).
function cornerOf(r, W, H) {
    return (r.y + r.h / 2 < H / 2 ? "top" : "bottom") + "-" + (r.x + r.w / 2 < W / 2 ? "left" : "right");
}
function snapCorner(r, W, H, top) {
    const c = cornerOf(r, W, H);
    const w = Math.min(W, Math.round(r.w)), h = Math.min(H - (top || 0), Math.round(r.h));
    return { x: c.endsWith("left") ? 0 : W - w, y: c.startsWith("top") ? (top || 0) : H - h, w, h, corner: c };
}

function snap(v, grid) {
    const g = grid || 8;
    return Math.max(0, Math.round(Number(v) / g) * g);
}

function clampRect(r, W, H) {
    const w = Math.max(MIN, Math.min(W, Math.round(r.w)));
    const h = Math.max(MIN, Math.min(H, Math.round(r.h)));
    return { x: Math.max(0, Math.min(W - w, Math.round(r.x))), y: Math.max(0, Math.min(H - h, Math.round(r.y))), w, h };
}

function newWidget(type, screen, existing, W, H) {
    const t = TYPES[type];
    if (!t) return null;
    const ids = (existing || []).map(w => w.id);
    let n = (existing || []).length + 1, id = type + "-" + n;
    while (ids.indexOf(id) >= 0) id = type + "-" + (++n);
    const w = Math.min(t.w, W), h = Math.min(t.h, H);
    return { id, type, screen, x: snap((W - w) / 2, 8), y: snap((H - h) / 2, 8), w, h, opacity: 1, options: JSON.parse(JSON.stringify(t.options)) };
}

// Ids must be unique over all screens (the editor finds a widget by id). Older builds checked
// only the widget's own screen, so a twin may be saved: later ones get "<id>-<n>".
function uniqueIds(list) {
    const ids = new Set(list.map(w => w.id)), seen = new Set();
    return list.map(w => {
        if (!seen.has(w.id)) { seen.add(w.id); return w; }
        let n = 2;
        while (ids.has(w.id + "-" + n)) n++;
        const id = w.id + "-" + n;
        ids.add(id); seen.add(id);
        return Object.assign({}, w, { id });
    });
}

// Old fixed desktop (clock/weather/visualiser settings) → initial widget list for a screen.
function migrateLegacy(desk, screen, W, H, top) {
    const out = [];
    const d = desk || {};
    const c = d.clock || {}, wt = d.weather || {}, v = d.visualiser || {};
    if (c.enabled !== false) {
        const pos = c.position || "top-left", t = TYPES.clock;
        const x = pos.endsWith("left") ? 60 : pos.endsWith("right") ? W - t.w - 60 : (W - t.w) / 2;
        const y = pos.startsWith("top") ? (top || 0) + 60 : pos.startsWith("bottom") ? H - t.h - 140 : (H - t.h) / 2;
        out.push({ id: "clock-1", type: "clock", screen, x: snap(x), y: snap(y), w: t.w, h: t.h, opacity: 1, options: { style: c.face || "big", showDate: true } });
    }
    if (wt.enabled !== false) {
        const cl = out[0];
        out.push({ id: "weather-1", type: "weather", screen, x: cl ? cl.x : 60, y: cl ? cl.y + cl.h + 8 : (top || 0) + 60, w: TYPES.weather.w, h: TYPES.weather.h, opacity: 1, options: {} });
    }
    if (v.enabled !== false) {
        const h = Math.max(MIN, Number(v.height) || 300);
        out.push({ id: "visualiser-1", type: "visualiser", screen, x: 0, y: H - h, w: W, h, opacity: 1, options: { style: v.style === "centered" || v.style === "wave" ? v.style : "bars" } });
    }
    return out;
}

// The list with each widget's screen mapped (saved by monitor key ↔ used by port: Config.screenKey)
function withScreens(list, f) {
    return (list || []).map(w => Object.assign({}, w, { screen: f(w.screen) }));
}

if (typeof module !== "undefined") module.exports = { buttonArgv, withScreens, CATEGORIES, TYPES, opt, toggleMulti, panelSide, METRICS, usageRows, freeSensor, toggleMetric, moveMetric, lookOf, rowGrows, LOOKS, GAUGE, gaugeAngle, setCell, moveCell, parseMounts, MIN, snap, clampRect, cornerOf, snapCorner, newWidget, uniqueIds, migrateLegacy };
