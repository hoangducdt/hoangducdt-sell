const K = (typeof require !== "undefined") ? require("./kdl.js") : null;

const SCHEMA = [
    { key: "open-floating", label: "Mở dạng nổi", desc: "Cửa sổ mở ra ở lớp nổi thay vì xếp vào cột", kind: "bool", group: "Khi mở" },
    { key: "open-fullscreen", label: "Mở toàn màn hình", desc: "Cửa sổ mở ra ở chế độ toàn màn hình", kind: "bool", group: "Khi mở" },
    { key: "open-maximized", label: "Mở tối đa cột", desc: "Cột của cửa sổ chiếm hết bề ngang màn hình", kind: "bool", group: "Khi mở" },
    { key: "open-maximized-to-edges", label: "Mở tối đa sát mép", desc: "Tối đa hoá thật sự, phủ cả khoảng cách quanh cửa sổ", kind: "bool", group: "Khi mở" },
    { key: "open-focused", label: "Được chọn khi mở", desc: "Tắt để cửa sổ mở ra mà không giành bàn phím (vd thông báo)", kind: "bool", group: "Khi mở" },
    { key: "open-on-output", label: "Mở trên màn hình", desc: "Tên màn hình, vd DP-1", kind: "text", group: "Khi mở" },
    { key: "open-on-workspace", label: "Mở trên workspace", desc: "Tên workspace có tên (named workspace)", kind: "text", group: "Khi mở" },
    { key: "default-column-width", label: "Độ rộng cột ban đầu", desc: "Tỉ lệ màn hình hoặc số pixel cố định", kind: "size", group: "Kích thước & vị trí" },
    { key: "default-window-height", label: "Chiều cao ban đầu", desc: "Tỉ lệ màn hình hoặc số pixel cố định", kind: "size", group: "Kích thước & vị trí" },
    { key: "default-column-display", label: "Kiểu hiển thị cột", desc: "Thường (xếp dọc) hoặc dạng tab", kind: "choice", choices: ["normal", "tabbed"], group: "Kích thước & vị trí" },
    { key: "default-floating-position", label: "Vị trí khi nổi", desc: "Toạ độ x, y tính từ một góc màn hình", kind: "position", group: "Kích thước & vị trí" },
    { key: "min-width", label: "Rộng tối thiểu", desc: "Pixel", kind: "number", min: 0, max: 8000, step: 10, group: "Kích thước & vị trí" },
    { key: "max-width", label: "Rộng tối đa", desc: "Pixel", kind: "number", min: 0, max: 8000, step: 10, group: "Kích thước & vị trí" },
    { key: "min-height", label: "Cao tối thiểu", desc: "Pixel", kind: "number", min: 0, max: 8000, step: 10, group: "Kích thước & vị trí" },
    { key: "max-height", label: "Cao tối đa", desc: "Pixel", kind: "number", min: 0, max: 8000, step: 10, group: "Kích thước & vị trí" },
    { key: "opacity", label: "Độ đục", desc: "1 = đục hoàn toàn", kind: "number", float: true, min: 0.1, max: 1, step: 0.01, group: "Hiển thị" },
    { key: "geometry-corner-radius", label: "Bo góc", desc: "Bán kính bo góc của cửa sổ (pixel)", kind: "number", min: 0, max: 48, step: 1, group: "Hiển thị" },
    { key: "clip-to-geometry", label: "Cắt theo góc bo", desc: "Cắt nội dung cửa sổ theo hình đã bo góc", kind: "bool", group: "Hiển thị" },
    { key: "draw-border-with-background", label: "Vẽ nền sau viền", desc: "Tắt để nền trong suốt của app nhìn thấy hình nền", kind: "bool", group: "Hiển thị" },
    { key: "border", label: "Viền", desc: "Viền quanh cửa sổ: tắt, hoặc bật với độ dày và màu riêng", kind: "deco", group: "Hiển thị" },
    { key: "focus-ring", label: "Viền cửa sổ đang dùng", desc: "Viền sáng của cửa sổ đang dùng", kind: "deco", group: "Hiển thị" },
    { key: "shadow", label: "Bóng đổ", desc: "Bóng dưới cửa sổ: tắt, hoặc bật với độ mềm, độ lan, màu", kind: "shadow", group: "Hiển thị" },
    { key: "background-effect", label: "Hiệu ứng nền", desc: "Làm mờ (blur) phía sau cửa sổ trong suốt; xray = chỉ thấy hình nền", kind: "effect", group: "Hiển thị" },
    { key: "block-out-from", label: "Ẩn khi chia sẻ màn hình", desc: "Cửa sổ thành ô đen khi phát/ghi màn hình", kind: "choice", choices: ["screencast", "screen-capture"], group: "Khác" },
    { key: "variable-refresh-rate", label: "Tần số quét thay đổi (VRR)", desc: "Bật VRR khi cửa sổ hiện trên màn hình (game)", kind: "bool", group: "Khác" },
    { key: "scroll-factor", label: "Tốc độ cuộn", desc: "Nhân tốc độ cuộn chuột/touchpad cho app này", kind: "number", float: true, min: 0.1, max: 5, step: 0.1, group: "Khác" },
    { key: "tiled-state", label: "Báo trạng thái xếp ô", desc: "Cho app biết nó đang được xếp ô (bỏ bo góc/bóng tự vẽ)", kind: "bool", group: "Khác" },
    { key: "baba-is-float", label: "Baba is float", desc: "Cửa sổ nổi bồng bềnh lên xuống (vui)", kind: "bool", group: "Khác" }
];
const HEADER = "Quy tắc cửa sổ của niri — chỉnh ở Settings → Quy tắc cửa sổ (Hoàng Đức Sell).";
const BY_KEY = {};
for (const p of SCHEMA) BY_KEY[p.key] = p;
const MATCH_BOOL = ["is-active", "is-focused", "is-active-in-column", "is-floating", "is-window-cast-target", "is-urgent", "at-startup"];

const STATES = [
    { key: "is-floating", label: "Đang nổi" }, { key: "is-focused", label: "Đang được dùng" }, { key: "is-active", label: "Là cửa sổ chính của workspace" },
    { key: "is-active-in-column", label: "Là cửa sổ chính của cột" }, { key: "is-urgent", label: "Đang cần chú ý" },
    { key: "is-window-cast-target", label: "Đang được chia sẻ" }, { key: "at-startup", label: "Mở trong 60 giây đầu sau đăng nhập" }
];
function condParts(c) {
    return Object.keys(c || {}).map(k => { const s = STATES.find(x => x.key === k); return s ? { key: k, label: s.label, value: c[k] } : { key: k, value: c[k] }; });
}
function withCond(c, key, value) {
    const o = Object.assign({}, c);
    if (value === undefined) delete o[key]; else o[key] = value;
    return o;
}
function patternOk(t) {
    const js = String(t).replace(/\(\?[a-zA-Z]*(-[a-zA-Z]+)?\)/g, "").replace(/\(\?[a-zA-Z]*(-[a-zA-Z]+)?:/g, "(?:").replace(/\(\?P</g, "(?<");
    try { new RegExp(js); return true; } catch (e) { return false; }
}
function putCond(rule, word, i, c) {
    const out = { match: rule.match.slice(), exclude: rule.exclude.slice() }, l = out[word], full = c && Object.keys(c).length > 0;
    if (i < 0) { if (full) l.push(c); }
    else if (full) l[i] = c;
    else l.splice(i, 1);
    return out;
}

function kdlString(raw) {
    const s = String(raw);
    const r = /^(?:r(#*)|(#+))"([\s\S]*)"(?:\1|\2)$/.exec(s);
    if (r && (r[1] !== undefined || r[2])) return r[3];
    if (s.length < 2 || s[0] !== '"' || s[s.length - 1] !== '"') return s;
    const t = s.slice(1, -1), E = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", s: " ", "\\": "\\", '"': '"', "/": "/" };
    let out = "";
    for (let i = 0; i < t.length; i++) {
        if (t[i] !== "\\") { out += t[i]; continue; }
        const c = t[i + 1], u = c === "u" ? /^\{([0-9a-fA-F]{1,6})\}/.exec(t.slice(i + 2)) : null;
        if (u && parseInt(u[1], 16) <= 0x10ffff) { out += String.fromCodePoint(parseInt(u[1], 16)); i += 2 + u[0].length - 1; }
        else if (c !== undefined && Object.prototype.hasOwnProperty.call(E, c)) { out += E[c]; i++; }
        else out += "\\";
    }
    return out;
}
function unquote(raw) {
    const s = String(raw);
    if (s[0] === '"' || /^(?:r#*|#+)"/.test(s)) return kdlString(s);
    if (s === "true") return true;
    if (s === "false") return false;
    const n = Number(s);
    return isFinite(n) && s !== "" ? n : s;
}
function quote(v) {
    if (typeof v === "boolean" || typeof v === "number") return String(v);
    const s = String(v);
    if (/["\\]/.test(s)) { let h = "#"; while (s.indexOf('"' + h) >= 0) h += "#"; return "r" + h + '"' + s + '"' + h; }
    return '"' + s + '"';
}
const num = v => { const n = typeof v === "number" ? v : Number(unquote(v)); return isFinite(n) ? n : 0; };

function flt(v) { const n = Math.round(Number(v) * 100000) / 100000; return Number.isInteger(n) ? n.toFixed(1) : String(n); }
function gapOf(text) {
    const comments = [], rest = [], all = [];
    for (const line of String(text).split("\n")) {
        const clean = line.replace(/^[\s;]+(?=;|\/\/|$)/, "").replace(/^\s*;+/, ""), t = clean.trim();
        if (!t) continue;
        all.push(clean.replace(/\s+$/, ""));
        if (t.startsWith("//")) comments.push(t);
        else rest.push(t);
    }
    return rest.length ? { comments: [], raw: all.join("\n").trim() } : { comments, raw: "" };
}

function readProp(node, text) {
    const p = BY_KEY[node.name];
    const kids = node.children || [];
    const child = name => kids.find(c => c.name === name);
    if (!p) return undefined;
    switch (p.kind) {
    case "bool": return node.args.length ? unquote(node.args[0]) === true : true;
    case "number": return node.args.length > 1 ? undefined : num(node.args[0]);
    case "text": case "choice": return String(unquote(node.args[0] ?? '""'));
    case "size": {
        const c = kids[0];
        if (!c) return {};
        return c.name === "proportion" ? { proportion: num(c.args[0]) } : c.name === "fixed" ? { fixed: num(c.args[0]) } : {};
    }
    case "position": return { x: num(node.props.x ?? 0), y: num(node.props.y ?? 0), "relative-to": String(unquote(node.props["relative-to"] ?? '"top-left"')) };
    case "deco": case "shadow": {
        const o = {};
        if (child("off")) o.off = true;
        if (child("on")) o.on = true;
        for (const c of kids) {
            if (["width", "softness", "spread"].indexOf(c.name) >= 0) o[c.name] = num(c.args[0]);
            else if (/-color$|^color$/.test(c.name)) o[c.name] = String(unquote(c.args[0]));
            else if (c.name === "offset") o.offset = { x: num(c.props.x ?? 0), y: num(c.props.y ?? 0) };
            else if (c.name !== "on" && c.name !== "off") (o.raw = o.raw || []).push(text.slice(c.start, c.end).trim());
        }
        return o;
    }
    case "effect": {
        const o = {};
        for (const c of kids) {
            if (c.name === "blur" || c.name === "xray") o[c.name] = c.args.length ? unquote(c.args[0]) === true : true;
            else (o.raw = o.raw || []).push(text.slice(c.start, c.end).trim());
        }
        return o;
    }
    }
    return undefined;
}

function readMatch(node) {
    const o = {};
    for (const k in node.props) o[k] = MATCH_BOOL.indexOf(k) >= 0 ? unquote(node.props[k]) === true : String(unquote(node.props[k]));
    return o;
}

function parse(text, kdlParse) {
    const s = String(text || "");
    const tree = (kdlParse || K.parse)(s);
    const nodes = tree.children || tree;
    const rules = [];
    let other = "", prevEnd = 0;
    const keepRaw = g => { if (g.raw) other += g.raw + "\n\n"; };
    for (const n of nodes) {
        const g = gapOf(s.slice(prevEnd, n.start));
        keepRaw(g);
        const note = g.raw ? "" : g.comments.map(l => l.replace(/^\/\/\s?/, "")).filter(l => l !== HEADER).join("\n");
        if (n.name === "window-rule") {
            const r = { match: [], exclude: [], set: {}, extra: [], note };
            let at = n.open >= 0 ? n.open + 1 : n.end;
            for (const c of n.children || []) {
                const cg = gapOf(s.slice(at, c.start));
                for (const l of cg.comments) r.extra.push(l);
                if (cg.raw) r.extra.push(cg.raw);
                at = c.end;
                if (c.name === "match") r.match.push(readMatch(c));
                else if (c.name === "exclude") r.exclude.push(readMatch(c));
                else {
                    const v = readProp(c, s);
                    if (v === undefined) r.extra.push(s.slice(c.start, c.end).trim());
                    else r.set[c.name] = v;
                }
            }
            if (n.close >= 0) {
                const cg = gapOf(s.slice(at, n.close));
                for (const l of cg.comments) r.extra.push(l);
                if (cg.raw) r.extra.push(cg.raw);
            }
            rules.push(r);
        } else {
            other += (note ? note.split("\n").map(l => "// " + l).join("\n") + "\n" : "") + s.slice(n.start, n.end).trim() + "\n\n";
        }
        prevEnd = n.end;
    }
    const tail = gapOf(s.slice(prevEnd));
    if (tail.raw) other += tail.raw + "\n\n";
    else if (tail.comments.length) other += tail.comments.filter(l => l !== "// " + HEADER).join("\n") + "\n\n";
    return { rules, other: other.trim() };
}

const condKey = r => JSON.stringify([r.match, r.exclude]);
function merge(model) {
    const out = [], at = {}, from = {};
    model.rules.forEach((r, j) => {
        const k = condKey(r);
        const blocked = at[k] !== undefined && model.rules.slice(from[k] + 1, j).some(x => Object.keys(r.set).some(p => x.set[p] !== undefined));
        if (at[k] === undefined || blocked) { at[k] = out.length; from[k] = j; out.push({ match: r.match, exclude: r.exclude, set: Object.assign({}, r.set), extra: r.extra.slice(), note: r.note }); return; }
        const t = out[at[k]];
        Object.assign(t.set, r.set);
        for (const e of r.extra) if (t.extra.indexOf(e) < 0) t.extra.push(e);
        if (r.note && (t.note || "").indexOf(r.note) < 0) t.note = t.note ? t.note + "\n" + r.note : r.note;
        from[k] = j;
    });
    return { rules: out, other: model.other };
}

function plainId(re) {
    const s = String(re || "");
    const t = s.replace(/^\^/, "").replace(/\$$/, "");
    return /[\\]\.|^[A-Za-z0-9_.-]+$/.test(t.replace(/\\\./g, "")) ? t.replace(/\\\./g, ".") : s;
}
function apps(model) {
    const groups = {};
    const order = [];
    model.rules.forEach((r, i) => {
        const id = r.match.length && r.match[0]["app-id"] ? plainId(r.match[0]["app-id"]) : "*";
        if (!groups[id]) { groups[id] = { key: id, rules: [] }; order.push(id); }
        groups[id].rules.push(i);
    });
    order.sort((a, b) => (a === "*" ? -1 : b === "*" ? 1 : a.toLowerCase().localeCompare(b.toLowerCase())));
    return order.map(k => ({ key: k, rules: groups[k].rules.map(i => i) }));
}

function writeProp(key, v, pad) {
    const p = BY_KEY[key];
    const i = pad + "    ";
    switch (p.kind) {
    case "bool": return pad + key + " " + (v ? "true" : "false");
    case "number": return pad + key + " " + (p.float ? flt(v) : Math.round(Number(v)));
    case "text": case "choice": return pad + key + " " + quote(v);
    case "size": return pad + key + " { " + (v.proportion !== undefined ? "proportion " + flt(v.proportion) + "; " : v.fixed !== undefined ? "fixed " + v.fixed + "; " : "") + "}";
    case "position": return pad + key + " x=" + v.x + " y=" + v.y + " relative-to=" + quote(v["relative-to"] || "top-left");
    case "deco": case "shadow": {
        const l = [];
        if (v.off) l.push(i + "off");
        if (v.on) l.push(i + "on");
        for (const k of ["width", "softness", "spread"]) if (v[k] !== undefined) l.push(i + k + " " + v[k]);
        if (v.offset) l.push(i + "offset x=" + v.offset.x + " y=" + v.offset.y);
        for (const k in v) if (/-color$|^color$/.test(k)) l.push(i + k + " " + quote(v[k]));
        for (const r of v.raw || []) l.push(i + r);
        if (v.off && l.length === 1) return pad + key + " { off; }";
        return pad + key + " {\n" + l.join("\n") + "\n" + pad + "}";
    }
    case "effect": {
        const l = [];
        for (const k of ["blur", "xray"]) if (v[k] !== undefined) l.push(i + k + " " + (v[k] ? "true" : "false"));
        for (const r of v.raw || []) l.push(i + r);
        return pad + key + " {\n" + l.join("\n") + "\n" + pad + "}";
    }
    }
    return "";
}
function matchProps(m) { return Object.keys(m).map(k => k + "=" + (MATCH_BOOL.indexOf(k) >= 0 ? (m[k] ? "true" : "false") : quote(m[k]))).join(" "); }
function writeMatch(word, m) { return "    " + word + " " + matchProps(m); }
function shapeExcludes(model) {
    const out = [];
    for (const r of model.rules) {
        const own = r.set["geometry-corner-radius"] !== undefined || r.set["clip-to-geometry"] !== undefined
            || r.extra.some(e => /^(geometry-corner-radius|clip-to-geometry)\b/.test(e));
        if (!own) continue;
        for (const m of r.match) if (Object.keys(m).length) { const t = matchProps(m); if (out.indexOf(t) < 0) out.push(t); }
    }
    return out;
}

function serialize(model) {
    const out = ["// " + HEADER, ""];
    for (const r of model.rules) {
        if (r.note) for (const l of r.note.split("\n")) out.push("// " + l);
        out.push("window-rule {");
        for (const m of r.match) out.push(writeMatch("match", m));
        for (const m of r.exclude) out.push(writeMatch("exclude", m));
        for (const p of SCHEMA) if (r.set[p.key] !== undefined) out.push(writeProp(p.key, r.set[p.key], "    "));
        for (const e of r.extra) out.push("    " + e);
        out.push("}", "");
    }
    if (model.other) out.push(model.other, "");
    return out.join("\n");
}

const copy = m => JSON.parse(JSON.stringify(m));
function setProp(model, i, key, value) { const m = copy(model); if (m.rules[i]) m.rules[i].set[key] = value; return m; }
function removeProp(model, i, key) { const m = copy(model); if (m.rules[i]) delete m.rules[i].set[key]; return m; }
function setConds(model, i, match, exclude) { const m = copy(model); if (m.rules[i]) { m.rules[i].match = match; m.rules[i].exclude = exclude; } return m; }
function addRule(model, match) { const m = copy(model); m.rules.push({ match: match || [], exclude: [], set: {}, extra: [], note: "" }); return m; }
function appRegex(appId) { return "^" + String(appId).replace(/[.*+?^$()[\]{}|\\]/g, c => "\\" + c) + "$"; }
function keyOf(appId) { return plainId(appRegex(appId)); }
function addApp(model, appId) { return addRule(model, [{ "app-id": appRegex(appId) }]); }
const _same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function change(model, op) {
    const i = op.i;
    switch (op.do) {
    case "set": return setProp(model, i, op.key, op.value);
    case "unset": return removeProp(model, i, op.key);
    case "conds": return setConds(model, i, op.match, op.exclude);
    case "add": return addRule(model, op.match);
    case "app": return addApp(model, op.id);
    case "remove": return removeRule(model, i);
    }
    return model;
}
function step(model, op) { return op.i === undefined ? op : Object.assign({ was: copy(model.rules[op.i]) }, op); }
function replay(model, steps) {
    let m = model;
    for (const s of steps) {
        const i = s.i === undefined ? undefined : m.rules.findIndex(r => _same(r, s.was));
        if (i === -1) return null;
        m = change(m, Object.assign({}, s, { i }));
    }
    return m;
}
function removeRule(model, i) { const m = copy(model); m.rules.splice(i, 1); return m; }
function defaultOf(key) {
    const p = BY_KEY[key];
    switch (p && p.kind) {
    case "bool": return true;
    case "number": return key === "opacity" ? 0.9 : key === "scroll-factor" ? 1 : key === "geometry-corner-radius" ? 12 : 400;
    case "text": return "";
    case "choice": return p.choices[0];
    case "size": return { proportion: 0.5 };
    case "position": return { x: 32, y: 32, "relative-to": "top-left" };
    case "deco": return { on: true, width: 2 };
    case "shadow": return { on: true, softness: 30, spread: 5 };
    case "effect": return { blur: true, xray: false };
    }
    return true;
}

if (typeof module !== "undefined") module.exports = { change, step, replay, patternOk, STATES, condParts, withCond, putCond, shapeExcludes, matchProps, SCHEMA, MATCH_BOOL, parse, merge, apps, plainId, serialize, setProp, removeProp, setConds, addRule, addApp, appRegex, keyOf, removeRule, defaultOf, unquote, quote };
