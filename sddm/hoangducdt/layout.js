// Login / lock screen layout, shared by the SDDM theme (this directory) and the shell's lock
// screen (modules/lock): widgets centred at (x, y) as fractions of the screen. Settings → Login
// edits it; theme.conf carries it base64-encoded.
//   { widgets: [{ id, type, x, y, scale, opts }, …] }            the login screen's own (card, buttons, date)
//   { widgets: [{ id, type, x, y, w, h, opts }, …] }             the desktop widgets (DESK): same views and
//       options as on the desktop (lib/widgets.js), in a w×h box (fractions of the screen)
// Plain functions (no .pragma): also loaded by node for the tests.

// desktop widget types (their options are the desktop ones; sized by a box)
var DESK = ["clock", "calendar", "text", "usage", "weather", "media", "lyrics", "visualiser", "user", "image"];
// default box (px on a 1920×1080 screen)
var DESK_SIZE = { clock: [420, 200], calendar: [300, 300], text: [360, 90], usage: [420, 160], weather: [360, 130],
                  media: [440, 170], lyrics: [520, 220], visualiser: [900, 220], user: [340, 110], image: [300, 300] };
var TYPES = ["date", "card", "buttons", "notifs"].concat(DESK);
// what the login screen (SDDM) can draw; the rest only shows on the lock screen
var SDDM_TYPES = ["date", "card", "buttons", "clock", "calendar", "text"];
function lockOnly(type) { return SDDM_TYPES.indexOf(type) < 0; }
function isDesk(type) { return DESK.indexOf(type) >= 0; }
var MULTI = ["text", "image", "usage"];   // types that can be added more than once
var CLOCK_STYLES = ["large", "light", "stacked", "minimal"];
var MAX_WIDGETS = 12;
// the editor's add picker: the login screen's own widgets' group (the desktop ones keep theirs)
var CATEGORY = { id: "login", label: "Đăng nhập", icon: "login" };

function _num(v, d) { return typeof v === "number" && isFinite(v) ? v : d; }
function _clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

// Options per widget type (the editor renders them; both screens draw them).
//   toggle · choice {choices} · slider {from, to, step} · text
function _c(v, l) { return { value: v, label: l }; }
var ALIGN = { key: "align", label: "Căn", kind: "choice", def: "center", choices: [_c("left", "Trái"), _c("center", "Giữa"), _c("right", "Phải")] };
var COLOR = { key: "color", label: "Màu", kind: "choice", def: "text", choices: [_c("text", "Chữ"), _c("accent", "Màu nhấn"), _c("white", "Trắng")] };
var SCHEMA = {
    date: { label: "Ngày", icon: "calendar_today", fields: [
        { key: "format", label: "Dạng ngày", kind: "choice", def: "long", choices: [_c("long", "Thứ, ngày tháng"), _c("short", "dd/MM"), _c("weekday", "Chỉ thứ"), _c("full", "Thứ, ngày tháng năm")] },
        { key: "size", label: "Cỡ chữ", kind: "slider", def: 26, from: 12, to: 72, step: 1 },
        COLOR, ALIGN] },
    card: { label: "Khung đăng nhập", icon: "account_box", fields: [
        { key: "width", label: "Độ rộng", kind: "slider", def: 380, from: 300, to: 560, step: 10 },
        { key: "opacity", label: "Độ đục nền (%)", kind: "slider", def: 85, from: 0, to: 100, step: 5 },
        { key: "avatar", label: "Hiện ảnh đại diện", kind: "toggle", def: true },
        { key: "name", label: "Hiện tên", kind: "toggle", def: true }] },
    buttons: { label: "Nút nguồn", icon: "power_settings_new", fields: [
        { key: "layout", label: "Xếp", kind: "choice", def: "row", choices: [_c("row", "Hàng ngang"), _c("column", "Cột dọc")] },
        { key: "labels", label: "Hiện nhãn", kind: "toggle", def: false },
        { key: "size", label: "Cỡ nút", kind: "slider", def: 44, from: 32, to: 72, step: 2 }] },
    // 6.107: notifications since the lock (lock screen only; lib/locknotifs.js)
    notifs: { label: "Thông báo", icon: "notifications", fields: [
        { key: "content", label: "Nội dung", kind: "choice", def: "app", choices: [_c("show", "Hiện nội dung"), _c("app", "Chỉ tên app"), _c("count", "Chỉ số lượng")] },
        { key: "max", label: "Số dòng tối đa", kind: "slider", def: 4, from: 1, to: 8, step: 1 },
        { key: "width", label: "Độ rộng", kind: "slider", def: 380, from: 280, to: 560, step: 10 },
        { key: "actions", label: "Nút hành động của thông báo", kind: "toggle", def: false }] }
};
// desktop widget labels (the editor shows the desktop schema for their options)
var DESK_LABEL = { clock: "Đồng hồ", calendar: "Lịch", text: "Chữ", usage: "Tài nguyên", weather: "Thời tiết", media: "Nhạc",
                   lyrics: "Lời bài hát", visualiser: "Visualiser", user: "Người dùng", image: "Ảnh" };
function labelOf(type) { return SCHEMA[type] ? SCHEMA[type].label : (DESK_LABEL[type] || type); }
// old (v2) login-screen clock/text options → the desktop ones
var OLD_CLOCK = { large: "big", light: "minimal", stacked: "stacked", minimal: "minimal" };
function _deskOpts(type, raw) {
    var o = {};
    raw = raw || {};
    for (var k in raw) {
        var v = raw[k];
        if (typeof v === "function" || v === undefined) continue;
        o[k] = typeof v === "string" ? v.slice(0, 300) : (v !== null && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v);
    }
    if (type === "clock") {
        if (OLD_CLOCK[o.style]) o.style = OLD_CLOCK[o.style];
        if (o.showDate === undefined) o.showDate = false;          // the date has its own widget here
    }
    if (type === "calendar" && o.nav === undefined) o.nav = false;
    if (type === "text" && typeof o.text !== "string") o.text = "{hello}, {user}";   // a greeting by default
    return o;
}
// a desktop widget's default box (fractions of the screen)
function defaultBox(type) { var d = DESK_SIZE[type] || [300, 200]; return { w: d[0] / 1920, h: d[1] / 1080 }; }
function _deskBox(type, w, raw) {
    var d = DESK_SIZE[type] || [300, 200];
    var bw = _num(w.w, 0), bh = _num(w.h, 0);
    if (!(bw > 0 && bh > 0)) {
        // an old clock/text sized by its font: a box that fits it
        var px = raw && _num(raw.size, 0);
        if (type === "clock" && px > 0) { bh = px * 1.4 / 1080; bw = px * (raw.seconds ? 4.6 : 3.4) / 1920; }
        else if (type === "text" && px > 0) { bh = px * 1.8 / 1080; bw = d[0] / 1920; }
        else { bw = d[0] / 1920; bh = d[1] / 1080; }
    }
    return { w: _clamp(bw, 0.03, 1), h: _clamp(bh, 0.03, 1) };
}

function _opts(type, raw) {
    var o = {}, f = SCHEMA[type].fields;
    raw = raw || {};
    for (var i = 0; i < f.length; i++) {
        var d = f[i], v = raw[d.key];
        if (d.kind === "toggle") o[d.key] = typeof v === "boolean" ? v : (v === "yes" || v === "true" ? true : (v === "no" || v === "false" ? false : d.def));
        else if (d.kind === "slider") o[d.key] = typeof v === "number" && isFinite(v) ? _clamp(v, d.from, d.to) : d.def;
        else if (d.kind === "choice") o[d.key] = d.choices.some(function (c) { return c.value === v; }) ? v : d.def;
        else o[d.key] = typeof v === "string" ? v.slice(0, 200) : d.def;
    }
    return o;
}

function widget(type, x, y, extra) {
    var w = { type: type, x: x, y: y, scale: 1 };
    if (extra) for (var k in extra) w[k] = extra[k];
    return w;
}

// The layout the old options (card position left|center|right, clock style) looked like.
function fromLegacy(o) {
    o = o || {};
    var pos = o.position === "left" || o.position === "right" ? o.position : "center";
    var clock = ["large", "stacked", "minimal"].indexOf(o.clock) >= 0 ? o.clock : (o.clock === "none" ? "none" : "large");
    var cardX = pos === "left" ? 0.22 : pos === "right" ? 0.78 : 0.5;
    var out = [];
    if (clock !== "none") {
        var cx = pos === "left" ? 0.75 : pos === "right" ? 0.25 : 0.5;
        var cy = pos === "center" ? 0.3 : 0.45;
        out.push(widget("clock", cx, cy, { style: clock }));
        // the date used to sit under the big clocks: now a widget of its own
        if (clock !== "minimal") out.push(widget("date", cx, cy + (clock === "stacked" ? 0.2 : 0.12)));
    }
    out.push(widget("card", cardX, pos === "center" ? 0.62 : 0.5));
    out.push(widget("buttons", pos === "left" ? 0.85 : pos === "right" ? 0.15 : 0.5, 0.94));
    return { widgets: out };
}

function normalize(l) {
    var src = l && l.widgets && l.widgets.length !== undefined ? l.widgets : [];
    var seen = {}, ids = {}, out = [];
    for (var i = 0; i < src.length && out.length < MAX_WIDGETS; i++) {
        var w = src[i] || {};
        var type = w.type === "greeting" ? "text" : w.type;              // (before options)
        if (TYPES.indexOf(type) < 0) continue;
        if (MULTI.indexOf(type) < 0 && seen[type]) continue;            // one of each, except text
        seen[type] = true;
        var raw = w.opts || {};
        if (type === "clock" && w.style && !raw.style) raw = Object.assign({}, raw, { style: w.style });
        var id = typeof w.id === "string" && w.id && !ids[w.id] ? w.id : _newId(type, ids);
        ids[id] = true;
        var x = _clamp(_num(w.x, 0.5), 0, 1), y = _clamp(_num(w.y, 0.5), 0, 1);
        if (isDesk(type)) {
            var b = _deskBox(type, w, raw);
            if (type === "visualiser") {   // lives in the nearest corner, flush with it
                x = x < 0.5 ? b.w / 2 : 1 - b.w / 2;
                y = y < 0.5 ? b.h / 2 : 1 - b.h / 2;
            }
            out.push({ id: id, type: type, x: x, y: y, w: b.w, h: b.h, opts: _deskOpts(type, raw) });
        } else out.push({ id: id, type: type, x: x, y: y, scale: _clamp(_num(w.scale, 1), 0.5, 2.5), opts: _opts(type, raw) });
    }
    if (!seen.card) out.push({ id: _newId("card", ids), type: "card", x: 0.5, y: 0.6, scale: 1, opts: _opts("card", {}) });   // nobody could log in without it
    return { widgets: out };
}
function _newId(type, ids) {
    if (MULTI.indexOf(type) < 0 && !ids[type]) return type;
    for (var n = 1; ; n++) if (!ids[type + n]) return type + n;
}

// Top-left of a w×h widget centred at (x, y) on a W×H screen. The item is drawn scaled by
// wd.scale around its centre: the scaled box is what is kept on screen.
// opts.align anchors the box at x: its left edge, centre or right edge (text grows away from it).
function place(wd, W, H, w, h) {
    var k = _num(wd.scale, 1), sw = w * k, sh = h * k;
    var a = wd.opts && wd.opts.align, ax = wd.x * W;
    var left = a === "left" ? ax : a === "right" ? ax - sw : ax - sw / 2;
    var cx = _clamp(left, 0, Math.max(0, W - sw)) + sw / 2;
    var cy = _clamp(wd.y * H - sh / 2, 0, Math.max(0, H - sh)) + sh / 2;
    return { x: Math.round(cx - w / 2), y: Math.round(cy - h / 2) };
}

// The widget ids in order, as a string: a Repeater model that only changes when widgets come or
// go (moving or restyling one must not rebuild them all — a drag, a half-typed password).
function idsKey(l) { return JSON.stringify(normalize(l).widgets.map(function (w) { return w.id; })); }
function typesKey(l) { return JSON.stringify(normalize(l).widgets.map(function (w) { return w.type; })); }
// by id (the one-of-a-kind widgets' id is their type)
function find(l, id) {
    var ws = l && l.widgets ? l.widgets : [];
    for (var i = 0; i < ws.length; i++) if (ws[i].id === id || (!ws[i].id && ws[i].type === id)) return ws[i];
    return null;
}
function addable(l) {
    var n = normalize(l), have = n.widgets.map(function (w) { return w.type; });
    if (n.widgets.length >= MAX_WIDGETS) return [];
    return TYPES.filter(function (t) { return MULTI.indexOf(t) >= 0 || have.indexOf(t) < 0; });
}
function removable(type) { return type !== "card"; }
function add(l, type) {
    var n = normalize(l);
    if (addable(n).indexOf(type) < 0) return n;
    var ids = {};
    n.widgets.forEach(function (w) { ids[w.id] = true; });
    var y = type === "date" ? 0.42 : type === "text" ? 0.2 : 0.5;
    var id = _newId(type, ids);
    if (isDesk(type)) { var b = _deskBox(type, {}, null); n.widgets.push({ id: id, type: type, x: 0.5, y: y, w: b.w, h: b.h, opts: _deskOpts(type, {}) }); }
    else n.widgets.push({ id: id, type: type, x: 0.5, y: y, scale: 1, opts: _opts(type, {}) });
    return n;
}
function remove(l, id) {
    var n = normalize(l), w = find(n, id);
    if (!w || !removable(w.type)) return n;
    return { widgets: n.widgets.filter(function (x) { return x !== w; }) };
}
function setOpt(l, id, key, value) {
    var n = normalize(l);
    n.widgets.forEach(function (w) { if (w.id === id) { var o = Object.assign({}, w.opts); o[key] = value; w.opts = isDesk(w.type) ? _deskOpts(w.type, o) : _opts(w.type, o); } });
    return n;
}
// the screen corner a (visualiser) widget is in: top-left | top-right | bottom-left | bottom-right
function cornerOf(w) { return (w.y < 0.5 ? "top" : "bottom") + "-" + (w.x < 0.5 ? "left" : "right"); }
// a widget's size: a desktop widget's box (fractions), the others' scale factor
function resize(l, id, p) {
    var n = normalize(l);
    n.widgets.forEach(function (w) {
        if (w.id !== id) return;
        if (isDesk(w.type)) { if (p.w !== undefined) w.w = _clamp(p.w, 0.03, 1); if (p.h !== undefined) w.h = _clamp(p.h, 0.03, 1); }
        else if (p.scale !== undefined) w.scale = _clamp(p.scale, 0.5, 2.5);
    });
    return normalize(n);   // (a visualiser goes back flush with its corner)
}
// resize() from the bottom-right corner, the widget's top-left staying where it is drawn (as a
// desktop widget's does): box = its drawn (scaled) box before, px on a W×H screen. (x, y) is the
// centre — or with opts.align the left / right edge — so it moves by what the size grew.
function resizeFrom(l, id, p, box, W, H) {
    var n = resize(l, id, p), w = find(n, id), o = find(normalize(l), id);
    if (!w || !o || !box || !(W > 0 && H > 0)) return n;
    var k = isDesk(w.type) ? 1 : _num(w.scale, 1) / Math.max(0.01, _num(o.scale, 1));
    var nw = isDesk(w.type) ? w.w * W : box.width * k, nh = isDesk(w.type) ? w.h * H : box.height * k;
    var a = w.opts && w.opts.align;
    w.x = _clamp((box.x + (a === "left" ? 0 : a === "right" ? nw : nw / 2)) / W, 0, 1);
    w.y = _clamp((box.y + nh / 2) / H, 0, 1);
    return normalize(n);
}
// The widget put on a px rect { x, y, w, h } of a W×H screen (the editor's drag, snapped): a
// desktop widget's box becomes the rect; the others are scaled by rect.w / box.w (box = its drawn
// box before, { x, y, w, h }). Its top-left lands on the rect's (sizes clamped as in resize()).
function fromRect(l, id, rect, box, W, H) {
    var n = normalize(l), o = find(n, id);
    if (!o || !rect || !box || !(W > 0 && H > 0)) return n;
    var p = isDesk(o.type) ? { w: rect.w / W, h: rect.h / H }
                           : { scale: _num(o.scale, 1) * (box.w > 0 ? rect.w / box.w : 1) };
    var m = resize(n, id, p), w = find(m, id);
    var k = isDesk(w.type) ? 1 : _num(w.scale, 1) / Math.max(0.01, _num(o.scale, 1));
    var nw = isDesk(w.type) ? w.w * W : box.w * k, nh = isDesk(w.type) ? w.h * H : box.h * k;
    var a = w.opts && w.opts.align;
    w.x = _clamp((rect.x + (a === "left" ? 0 : a === "right" ? nw : nw / 2)) / W, 0, 1);
    w.y = _clamp((rect.y + nh / 2) / H, 0, 1);
    return normalize(m);
}
// text widget placeholders: {hello} the localised greeting, {user} login name, {name} full name (or the login)
function fillText(t, who) {
    who = who || {};
    return String(t || "").replace(/\{hello\}/g, who.hello || "").replace(/\{user\}/g, who.user || "").replace(/\{name\}/g, who.name || who.user || "");
}

// base64 of the JSON (theme.conf's INI would split a raw JSON value at its commas)
var _B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function _b64(s) {
    var out = "", i = 0;
    while (i < s.length) {
        var a = s.charCodeAt(i++), b = s.charCodeAt(i++), c = s.charCodeAt(i++);
        var n = (a << 16) | ((b || 0) << 8) | (c || 0);
        out += _B64[(n >> 18) & 63] + _B64[(n >> 12) & 63] + (isNaN(b) ? "=" : _B64[(n >> 6) & 63]) + (isNaN(c) ? "=" : _B64[n & 63]);
    }
    return out;
}
function _unb64(s) {
    if (!/^[A-Za-z0-9+/]+=*$/.test(s) || s.length % 4) return null;
    var out = "";
    for (var i = 0; i < s.length; i += 4) {
        var n = (_B64.indexOf(s[i]) << 18) | (_B64.indexOf(s[i + 1]) << 12) | ((s[i + 2] === "=" ? 0 : _B64.indexOf(s[i + 2])) << 6) | (s[i + 3] === "=" ? 0 : _B64.indexOf(s[i + 3]));
        out += String.fromCharCode((n >> 16) & 255);
        if (s[i + 2] !== "=") out += String.fromCharCode((n >> 8) & 255);
        if (s[i + 3] !== "=") out += String.fromCharCode(n & 255);
    }
    return out;
}
// UTF-8 first: a text widget can hold any character, base64 takes bytes
function encode(l) { return _b64(unescape(encodeURIComponent(JSON.stringify(normalize(l))))); }
function decode(s) {
    var t = _unb64(String(s || ""));
    if (!t) return null;
    try { return normalize(JSON.parse(decodeURIComponent(escape(t)))); } catch (e) { return null; }
}

if (typeof module !== "undefined") module.exports = { TYPES: TYPES, DESK: DESK, resize: resize, resizeFrom: resizeFrom, fromRect: fromRect, CATEGORY: CATEGORY, defaultBox: defaultBox, cornerOf: cornerOf, isDesk: isDesk, labelOf: labelOf, lockOnly: lockOnly, SCHEMA: SCHEMA, CLOCK_STYLES: CLOCK_STYLES, fromLegacy: fromLegacy, normalize: normalize, place: place,
    idsKey: idsKey, typesKey: typesKey, find: find, addable: addable, removable: removable, add: add, remove: remove, setOpt: setOpt, fillText: fillText, encode: encode, decode: decode };
