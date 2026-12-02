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

function unq(raw) { const s = String(raw); return s[0] === '"' ? JSON.parse(s) : s; }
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

if (typeof module !== "undefined") module.exports = { ANIMS, CURVES, gapLines, parse, serialize, defaultOf, springAt, springDuration, easeAt };
