// niri `animations { … }` (the animation file of the user's niri config) as data for Settings:
// { off, slowdown, anims: { name: { off } | { kind: "spring", damping-ratio, stiffness, epsilon }
//   | { kind: "easing", duration-ms, curve } }, extra: [raw lines] } and back to KDL.
// QML passes the KDL parser (Kdl.parse) to parse(); node requires it.
const K = (typeof require !== "undefined") ? require("./kdl.js") : null;

const ANIMS = [
    { key: "workspace-switch", label: "Chuyển workspace", desc: "Lướt lên/xuống giữa các workspace" },
    { key: "window-open", label: "Mở cửa sổ", desc: "Cửa sổ mới hiện ra" },
    { key: "window-close", label: "Đóng cửa sổ", desc: "Cửa sổ biến mất khi đóng" },
    { key: "horizontal-view-movement", label: "Cuộn ngang", desc: "Chuyển giữa các cột (focus sang trái/phải)" },
    { key: "window-movement", label: "Di chuyển cửa sổ", desc: "Cửa sổ đổi chỗ trong hàng cột" },
    { key: "window-resize", label: "Đổi cỡ cửa sổ", desc: "Cửa sổ to/nhỏ lại" },
    { key: "config-notification-open-close", label: "Thông báo cấu hình", desc: "Bảng báo lỗi/nạp lại cấu hình niri" },
    { key: "exit-confirmation-open-close", label: "Hỏi thoát niri", desc: "Hộp xác nhận thoát" },
    { key: "screenshot-ui-open", label: "Mở giao diện chụp màn hình", desc: "Màn chụp màn hình của niri" },
    { key: "overview-open-close", label: "Tổng quan", desc: "Mở/đóng chế độ tổng quan workspace" },
    { key: "recent-windows-close", label: "Đóng bảng cửa sổ gần đây", desc: "Bảng chuyển cửa sổ của niri" }
];
const CURVES = ["ease-out-quad", "ease-out-cubic", "ease-out-expo", "linear"];

// Window open/close styles, drawn by a niri custom-shader. Each side is the window's farthest
// state: scale (sx, sy) about the pivot (px, py), shift down by ty × height, opacity op — open
// goes from it to the window as it is, close from the window to it. `bounce`: the scale follows
// niri_progress unclamped (a spring that overshoots). `t`: the timing written with it.
const EFFECTS = [
    { id: "rise", label: "Bật từ đáy",
      open: { sx: 0.01, sy: 0.05, ty: 0, op: 0, px: 0.5, py: 1, t: { kind: "easing", "duration-ms": 150, curve: "ease-out-expo" } },
      close: { sx: 0.8, sy: 0.8, ty: 0, op: 0, px: 0.5, py: 0.5, t: { kind: "easing", "duration-ms": 150, curve: "ease-out-quad" } } },
    { id: "fade", label: "Mờ dần",
      open: { sx: 1, sy: 1, ty: 0, op: 0, px: 0.5, py: 0.5, t: { kind: "easing", "duration-ms": 200, curve: "ease-out-quad" } },
      close: { sx: 1, sy: 1, ty: 0, op: 0, px: 0.5, py: 0.5, t: { kind: "easing", "duration-ms": 160, curve: "ease-out-quad" } } },
    { id: "zoom", label: "Phóng",
      open: { sx: 0.6, sy: 0.6, ty: 0, op: 0, px: 0.5, py: 0.5, t: { kind: "easing", "duration-ms": 220, curve: "ease-out-expo" } },
      close: { sx: 0.6, sy: 0.6, ty: 0, op: 0, px: 0.5, py: 0.5, t: { kind: "easing", "duration-ms": 180, curve: "ease-out-cubic" } } },
    { id: "slide", label: "Trượt lên",
      open: { sx: 1, sy: 1, ty: 0.12, op: 0, px: 0.5, py: 0.5, t: { kind: "easing", "duration-ms": 250, curve: "ease-out-cubic" } },
      close: { sx: 1, sy: 1, ty: 0.12, op: 0, px: 0.5, py: 0.5, t: { kind: "easing", "duration-ms": 180, curve: "ease-out-quad" } } },
    { id: "pop", label: "Nảy",
      open: { sx: 0.5, sy: 0.5, ty: 0, op: 0, px: 0.5, py: 0.5, bounce: true, t: { kind: "spring", "damping-ratio": 0.6, stiffness: 600, epsilon: 0.001 } },
      close: { sx: 0.3, sy: 0.3, ty: 0, op: 0, px: 0.5, py: 0.5, t: { kind: "easing", "duration-ms": 160, curve: "ease-out-quad" } } },
    { id: "curtain", label: "Rèm",
      open: { sx: 1, sy: 0, ty: 0, op: 0, px: 0.5, py: 0.5, t: { kind: "easing", "duration-ms": 200, curve: "ease-out-cubic" } },
      close: { sx: 1, sy: 0, ty: 0, op: 0, px: 0.5, py: 0.5, t: { kind: "easing", "duration-ms": 160, curve: "ease-out-quad" } } }
];
const MARK = "// sell-effect: ";
// what Settings draws for them: the two pickers and their tiles (niri's own look first)
const EFFECT_SIDES = [
    { which: "open", label: "Kiểu mở cửa sổ", desc: "Chọn kiểu mở; kiểu đóng đi theo cho tới khi bạn chọn riêng bên dưới" },
    { which: "close", label: "Kiểu đóng cửa sổ", desc: "Hiệu ứng khi cửa sổ đóng" }
];
const EFFECT_OPTIONS = [{ value: "niri", label: "Mặc định niri" }].concat(EFFECTS.map(e => ({ value: e.id, label: e.label })));
function effectById(id) { return EFFECTS.find(e => e.id === id) || null; }
function glf(v) { return flt(v).indexOf(".") < 0 ? flt(v) + ".0" : flt(v); }
// the window at progress p (0 → 1 of the animation) for previews: open ends, close starts, as is
// niri's own (no shader), roughly, for the "niri default" tile's preview
const NIRI_LOOK = { id: "niri",
    open: { sx: 0.5, sy: 0.5, ty: 0, op: 0, px: 0.5, py: 0.5, t: { kind: "easing", "duration-ms": 150, curve: "ease-out-expo" } },
    close: { sx: 0.8, sy: 0.8, ty: 0, op: 0, px: 0.5, py: 0.5, t: { kind: "easing", "duration-ms": 150, curve: "ease-out-quad" } } };
function effectLook(id) { return id === "niri" ? NIRI_LOOK : effectById(id); }
function effectFrame(id, which, p) {
    const e = effectLook(id), s = e ? e[which] : null;
    if (!s) return { sx: 1, sy: 1, ty: 0, op: 1, px: 0.5, py: 0.5 };
    const k = which === "open" ? 1 - p : p, ks = which === "open" && !s.bounce ? Math.min(1, Math.max(0, k)) : k;
    const mix = (a, b, f) => a * (1 - f) + b * f, kc = Math.min(1, Math.max(0, k));
    return { sx: mix(1, s.sx, ks), sy: mix(1, s.sy, ks), ty: mix(0, s.ty, kc), op: mix(1, s.op, kc), px: s.px, py: s.py };
}
// GLSL for niri: open_color / close_color(coords_geo, size_geo) sampling the window texture
function shaderOf(id, which) {
    const e = effectById(id), s = e[which], open = which === "open";
    const q = open ? "1.0 - niri_clamped_progress" : "niri_clamped_progress";
    const qs = open && s.bounce ? "1.0 - niri_progress" : q;
    return [
        "vec4 " + which + "_color(vec3 coords_geo, vec3 size_geo) {",
        "    " + MARK + id,
        "    float k = " + q + ";",
        "    float ks = " + qs + ";",
        "    vec2 sc = max(mix(vec2(1.0), vec2(" + glf(s.sx) + ", " + glf(s.sy) + "), ks), vec2(0.001));",
        "    vec2 pv = vec2(" + glf(s.px) + ", " + glf(s.py) + ");",
        "    vec2 c = (coords_geo.xy - pv - vec2(0.0, " + glf(s.ty) + " * k)) / sc + pv;",
        "    if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0) return vec4(0.0);",
        "    vec3 t = niri_geo_to_tex * vec3(c, 1.0);",
        "    return texture2D(niri_tex, t.st) * mix(1.0, " + glf(s.op) + ", k);",
        "}"
    ].join("\n");
}
// the anim value a style writes for window-open/-close (its timing + the shader's style id)
function effectAnim(id, which) { const e = effectById(id); return Object.assign({}, e[which].t, { effect: id }); }
// the style an anim value shows: "niri" (default), "plain" (tuned, no shader), "custom" (own shader)
function effectOf(v) {
    if (v === undefined || v === null) return "niri";
    if (v.effect) return v.effect;
    return (v.extra || []).some(x => /^custom-shader\b/.test(x)) ? "custom" : "plain";
}

// A KDL string token → its text, as niri reads it: "…" with its escapes (\n \t \" \\ \u{…} …), raw
// r"…" / r#"…"# / #"…"#; never throws (an escape it doesn't know stays as written). A copy in each lib
// that reads KDL values (QML imports can't require one another): tests/niriopts.test.js keeps them equal
// (audit 6 R1#M2: JSON.parse threw on "\u{41}" and broke the niri options page)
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
function unq(raw) { return kdlString(raw); }
function numOf(raw) { const n = Number(unq(raw)); return isFinite(n) ? n : 0; }
// niri wants floats there: 1 → 1.0
function flt(v) { const n = Number(v); return Number.isInteger(n) ? n.toFixed(1) : String(n); }

const HEADER = "// Hiệu ứng của niri — chỉnh ở Settings → Cửa sổ → Hiệu ứng (Hoàng Đức Sell).";
// raw text between nodes: comments and slashdash/block-commented nodes, kept as they were
function gapLines(text) {
    const t = String(text).trim();
    if (!t) return [];
    const lines = t.split("\n").map(l => l.trim());
    // only "//" comment lines (and blank lines between them): one line each, else kept as it was
    return lines.every(l => l === "" || l.indexOf("//") === 0) ? lines : [t];
}

// m: { off, slowdown, anims, extra: [raw lines in the block], head/tail: raw text around it }
function parse(text, kdlParse) {
    const s = String(text || "");
    const tree = (kdlParse || K.parse)(s);
    const top = (tree.children || tree).find(n => n.name === "animations");
    const m = { off: false, slowdown: null, anims: {}, extra: [], head: "", tail: "" };
    if (!top) { m.head = s.split("\n").filter(l => l.trim() !== HEADER).join("\n").trim(); return m; }
    m.head = s.slice(0, top.start).split("\n").filter(l => l.trim() !== HEADER).join("\n").trim();
    m.tail = s.slice(top.end).trim();
    const known = {};
    for (const a of ANIMS) known[a.key] = true;
    let at = top.open + 1;
    for (const c of top.children || []) {
        m.extra.push(...gapLines(s.slice(at, c.start)));
        at = c.end;
        if (c.name === "off") m.off = true;
        else if (c.name === "slowdown") m.slowdown = numOf(c.args[0]);
        else if (known[c.name]) {
            const kids = c.children || [];
            if (!kids.length) continue;                         // `name {}` = niri's default
            if (kids.some(k => k.name === "off")) { m.anims[c.name] = { off: true }; continue; }
            const v = {}, extra = [];
            let ca = c.open + 1;
            for (const k of kids) {
                extra.push(...gapLines(s.slice(ca, k.start)));
                ca = k.end;
                if (k.name === "spring") Object.assign(v, { kind: "spring", "damping-ratio": numOf(k.props["damping-ratio"] ?? 1), stiffness: numOf(k.props.stiffness ?? 1000), epsilon: numOf(k.props.epsilon ?? 0.0001) });
                else if (k.name === "duration-ms") v["duration-ms"] = numOf(k.args[0]);
                else if (k.name === "curve") { v.curve = unq(k.args[0]); if (k.args.length > 1) v.bezier = k.args.slice(1).map(numOf); }
                else if (k.name === "custom-shader" && effectById((String(k.args[0] || "").split(MARK)[1] || "").split(/\s/)[0])) v.effect = String(k.args[0]).split(MARK)[1].split(/\s/)[0];
                else extra.push(s.slice(k.start, k.end).trim());
            }
            extra.push(...gapLines(s.slice(ca, c.close)));
            if (v.kind !== "spring") { v.kind = "easing"; if (v["duration-ms"] === undefined) v["duration-ms"] = 250; if (!v.curve) v.curve = "ease-out-cubic"; }
            if (extra.length) v.extra = extra;
            m.anims[c.name] = v;
        } else m.extra.push(s.slice(c.start, c.end).trim());
    }
    m.extra.push(...gapLines(s.slice(at, top.close)));
    return m;
}

function serialize(m) {
    const out = [HEADER];
    if (m.head) out.push(m.head);
    out.push("animations {");
    if (m.off) out.push("    off");
    if (m.slowdown !== null && m.slowdown !== undefined) out.push("    slowdown " + flt(m.slowdown));
    for (const a of ANIMS) {
        const v = m.anims[a.key];
        if (!v) continue;
        if (v.off) { out.push("    " + a.key + " { off; }"); continue; }
        out.push("    " + a.key + " {");
        if (v.kind === "spring") out.push("        spring damping-ratio=" + flt(v["damping-ratio"]) + " stiffness=" + Math.round(v.stiffness) + " epsilon=" + v.epsilon);
        else {
            out.push("        duration-ms " + Math.round(v["duration-ms"]));
            out.push("        curve \"" + v.curve + "\"" + (v.curve === "cubic-bezier" && v.bezier ? " " + v.bezier.map(flt).join(" ") : ""));
        }
        if (v.effect && effectById(v.effect) && (a.key === "window-open" || a.key === "window-close")) {
            const which = a.key === "window-open" ? "open" : "close";
            out.push("        custom-shader r#\"");
            for (const l of shaderOf(v.effect, which).split("\n")) out.push("            " + l);
            out.push("        \"#");
        }
        for (const e of v.extra || []) out.push("        " + e);
        out.push("    }");
    }
    for (const e of m.extra || []) out.push("    " + e);
    out.push("}");
    if (m.tail) out.push(m.tail);
    out.push("");
    return out.join("\n");
}

function defaultOf(kind) {
    return kind === "spring" ? { kind: "spring", "damping-ratio": 1, stiffness: 800, epsilon: 0.0001 }
                             : { kind: "easing", "duration-ms": 250, curve: "ease-out-cubic" };
}

// For the preview in Settings: where a niri spring (mass 1, stiffness k, damping ratio dr) going
// 0 → 1 is after t seconds, how long it takes to settle within epsilon, and the easing curves.
function springAt(t, dr, k) {
    if (t <= 0) return 0;
    const w = Math.sqrt(k), z = dr;
    if (Math.abs(z - 1) < 1e-6) return 1 - Math.exp(-w * t) * (1 + w * t);
    if (z < 1) {
        const wd = w * Math.sqrt(1 - z * z);
        return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + z * w / wd * Math.sin(wd * t));
    }
    const s = w * Math.sqrt(z * z - 1), r1 = -z * w + s, r2 = -z * w - s;
    return 1 - (r2 * Math.exp(r1 * t) - r1 * Math.exp(r2 * t)) / (r2 - r1);
}
function springDuration(dr, k, eps) {
    const e = Math.max(eps || 0.0001, 1e-6) * 10;
    let last = 0;
    for (let t = 0; t < 5; t += 0.005) if (Math.abs(springAt(t, dr, k) - 1) > e) last = t;
    return last + 0.005;
}
function bezierAt(x, p) {
    // y at x on the cubic bezier (0,0) (p0,p1) (p2,p3) (1,1): solve for the curve's t by bisection
    const c = (t, a, b) => 3 * a * t * (1 - t) * (1 - t) + 3 * b * t * t * (1 - t) + t * t * t;
    let lo = 0, hi = 1;
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (c(mid, p[0], p[2]) < x) lo = mid; else hi = mid; }
    return c((lo + hi) / 2, p[1], p[3]);
}
function easeAt(t, curve, bezier) {
    const x = Math.min(1, Math.max(0, t));
    if (curve === "cubic-bezier" && bezier && bezier.length === 4) return x <= 0 ? 0 : x >= 1 ? 1 : bezierAt(x, bezier);
    if (curve === "linear") return x;
    if (curve === "ease-out-quad") return 1 - (1 - x) * (1 - x);
    if (curve === "ease-out-expo") return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
    return 1 - Math.pow(1 - x, 3);
}

if (typeof module !== "undefined") module.exports = { ANIMS, CURVES, EFFECTS, EFFECT_SIDES, EFFECT_OPTIONS, effectLook, effectFrame, shaderOf, effectAnim, effectOf, gapLines, parse, serialize, defaultOf, springAt, springDuration, easeAt };
