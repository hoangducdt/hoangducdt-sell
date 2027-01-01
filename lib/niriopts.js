const K0 = (typeof require !== "undefined") ? require("./kdl.js") : null;

const LAYOUT = [
    { key: "layout.background-color", kind: "color", group: "Nền & cột", label: "Màu nền workspace", desc: "\"transparent\" để thấy hình nền của shell", def: "transparent" },
    { key: "layout.preset-column-widths", kind: "widths", group: "Nền & cột", label: "Các độ rộng cột (Mod+R)", desc: "Phím đổi độ rộng cột lần lượt qua các mức này", def: [{ kind: "proportion", v: 0.33333 }, { kind: "proportion", v: 0.5 }, { kind: "proportion", v: 0.66667 }] },
    { key: "layout.preset-window-heights", kind: "widths", group: "Nền & cột", label: "Các chiều cao cửa sổ (Mod+Shift+R)", desc: "Các mức chiều cao khi xếp chồng trong một cột", def: [{ kind: "proportion", v: 0.33333 }, { kind: "proportion", v: 0.5 }, { kind: "proportion", v: 0.66667 }] },
    { key: "layout.default-column-display", kind: "choice", group: "Nền & cột", label: "Kiểu cột mặc định", desc: "Cột mới xếp chồng (normal) hay dạng tab (tabbed)", choices: ["normal", "tabbed"], def: "normal" },
    { key: "layout.always-center-single-column", kind: "flag", group: "Nền & cột", label: "Căn giữa khi chỉ có một cột", desc: "Một cửa sổ duy nhất nằm giữa màn hình" },
    { key: "layout.empty-workspace-above-first", kind: "flag", group: "Nền & cột", label: "Workspace trống phía trên", desc: "Luôn có một workspace trống trên cái đầu tiên" },
    { key: "layout.struts.left", kind: "int", group: "Chừa lề màn hình", label: "Lề trái", desc: "Cửa sổ không phủ phần này (px)", min: 0, max: 600, def: 0 },
    { key: "layout.struts.right", kind: "int", group: "Chừa lề màn hình", label: "Lề phải", desc: "Cửa sổ không phủ phần này (px)", min: 0, max: 600, def: 0 },
    { key: "layout.struts.top", kind: "int", group: "Chừa lề màn hình", label: "Lề trên", desc: "Cửa sổ không phủ phần này (px)", min: 0, max: 600, def: 0 },
    { key: "layout.struts.bottom", kind: "int", group: "Chừa lề màn hình", label: "Lề dưới", desc: "Cửa sổ không phủ phần này (px)", min: 0, max: 600, def: 0 },
    { key: "layout.shadow.on", kind: "flag", group: "Bóng đổ", label: "Bóng đổ cửa sổ", desc: "niri vẽ bóng sau mỗi cửa sổ" },
    { key: "layout.shadow.softness", kind: "int", group: "Bóng đổ", label: "Độ mềm", desc: "Bán kính nhoè của bóng (px)", min: 0, max: 100, def: 30 },
    { key: "layout.shadow.spread", kind: "int", group: "Bóng đổ", label: "Độ lan", desc: "Bóng to hơn cửa sổ bao nhiêu (px)", min: 0, max: 50, def: 5 },
    { key: "layout.shadow.offset", kind: "xy", group: "Bóng đổ", label: "Độ lệch", desc: "Dịch bóng theo x, y (px)", min: -50, max: 50, def: { x: 0, y: 5 } },
    { key: "layout.shadow.color", kind: "color", group: "Bóng đổ", label: "Màu bóng", desc: "Có thể kèm độ trong (#0007)", def: "#0007" },
    { key: "layout.tab-indicator.off", kind: "flag", group: "Thanh báo tab của cột", label: "Tắt thanh báo tab", desc: "Không vẽ vạch cạnh cột dạng tab" },
    { key: "layout.tab-indicator.hide-when-single-tab", kind: "flag", group: "Thanh báo tab của cột", label: "Ẩn khi chỉ có một tab", desc: "Cột dạng tab còn một cửa sổ thì không vẽ" },
    { key: "layout.tab-indicator.place-within-column", kind: "flag", group: "Thanh báo tab của cột", label: "Nằm trong cột", desc: "Cửa sổ lùi vào chừa chỗ, thanh không đè lên khoảng cách giữa các cột" },
    { key: "layout.tab-indicator.position", kind: "choice", group: "Thanh báo tab của cột", label: "Cạnh đặt thanh", desc: "Trái, phải, trên hoặc dưới cột", choices: ["left", "right", "top", "bottom"], def: "left" },
    { key: "layout.tab-indicator.width", kind: "int", group: "Thanh báo tab của cột", label: "Độ dày thanh", desc: "Pixel", min: 1, max: 32, def: 4 },
    { key: "layout.tab-indicator.gap", kind: "int", group: "Thanh báo tab của cột", label: "Cách cửa sổ", desc: "Khoảng cách từ thanh tới cửa sổ (px); số âm = đè lên cửa sổ", min: -32, max: 32, def: 5 },
    { key: "layout.tab-indicator.gaps-between-tabs", kind: "int", group: "Thanh báo tab của cột", label: "Khoảng hở giữa các vạch", desc: "Pixel", min: 0, max: 32, def: 2 },
    { key: "layout.tab-indicator.corner-radius", kind: "int", group: "Thanh báo tab của cột", label: "Bo góc vạch", desc: "Pixel", min: 0, max: 16, def: 8 },
    { key: "layout.tab-indicator.active-color", kind: "color", group: "Thanh báo tab của cột", label: "Màu tab đang mở", desc: "Tắt thì theo màu viền cửa sổ đang dùng", def: "#ffc87f" },
    { key: "layout.tab-indicator.inactive-color", kind: "color", group: "Thanh báo tab của cột", label: "Màu các tab khác", desc: "Tắt thì theo màu viền thường", def: "#505050" },
    { key: "layout.insert-hint.off", kind: "flag", group: "Gợi ý khi kéo cửa sổ", label: "Tắt gợi ý vị trí chèn", desc: "Không tô chỗ cửa sổ sẽ rơi vào khi kéo" },
    { key: "layout.insert-hint.color", kind: "color", group: "Gợi ý khi kéo cửa sổ", label: "Màu gợi ý", desc: "Màu vùng sẽ chèn", def: "#ffc87f80" }
];
const INPUT = [
    { key: "input.workspace-auto-back-and-forth", kind: "flag", group: "Workspace", label: "Bấm lại số workspace để quay về", desc: "Chuyển tới workspace đang ở thì về workspace trước đó" },
    { key: "input.disable-power-key-handling", kind: "flag", group: "Workspace", label: "niri bỏ qua nút nguồn", desc: "Để hệ thống (logind) tự xử lý nút nguồn" },
    { key: "input.touchpad.scroll-method", kind: "choice", group: "Touchpad thêm", label: "Cách cuộn", desc: "Hai ngón, mép touchpad, hoặc giữ nút", choices: ["two-finger", "edge", "on-button-down", "no-scroll"], def: "two-finger" },
    { key: "input.touchpad.click-method", kind: "choice", group: "Touchpad thêm", label: "Cách bấm chuột phải", desc: "Theo vùng bấm (button-areas) hay số ngón (clickfinger)", choices: ["button-areas", "clickfinger"], def: "clickfinger" },
    { key: "input.touchpad.tap-button-map", kind: "choice", group: "Touchpad thêm", label: "Chạm 2/3 ngón", desc: "left-right-middle: 2 ngón = phải; left-middle-right: 2 ngón = giữa", choices: ["left-right-middle", "left-middle-right"], def: "left-right-middle" },
    { key: "input.touchpad.drag", kind: "bool", group: "Touchpad thêm", label: "Chạm rồi kéo", desc: "Chạm đúp giữ để kéo", def: true },
    { key: "input.touchpad.drag-lock", kind: "flag", group: "Touchpad thêm", label: "Khoá kéo", desc: "Nhấc ngón giữa chừng vẫn đang kéo" },
    { key: "input.touchpad.middle-emulation", kind: "flag", group: "Touchpad thêm", label: "Bấm hai nút = nút giữa", desc: "Bấm trái + phải cùng lúc thành chuột giữa" },
    { key: "input.touchpad.scroll-factor", kind: "float", group: "Touchpad thêm", label: "Tốc độ cuộn touchpad", desc: "Nhân tốc độ cuộn", min: 0.1, max: 3, step: 0.05, def: 1 },
    { key: "input.mouse.scroll-factor", kind: "float", group: "Chuột thêm", label: "Tốc độ cuộn chuột", desc: "Nhân tốc độ cuộn bánh xe", min: 0.1, max: 3, step: 0.05, def: 1 },
    { key: "input.mouse.middle-emulation", kind: "flag", group: "Chuột thêm", label: "Bấm hai nút = nút giữa", desc: "Bấm trái + phải cùng lúc thành chuột giữa" },
    { key: "input.mouse.scroll-method", kind: "choice", group: "Chuột thêm", label: "Cách cuộn chuột", desc: "Bánh xe, hoặc giữ nút rồi di chuột (on-button-down)", choices: ["no-scroll", "on-button-down"], def: "on-button-down" },
    { key: "input.keyboard.track-layout", kind: "choice", group: "Bàn phím thêm", label: "Nhớ kiểu bàn phím", desc: "Chung cả máy (global) hay riêng từng cửa sổ (window)", choices: ["global", "window"], def: "global" }
];
const MISC = [
    { key: "screenshot-path", kind: "path", group: "Chụp màn hình", label: "Nơi lưu ảnh chụp của niri", desc: "Tắt = chỉ chép vào clipboard (null); có thể dùng %Y-%m-%d %H-%M-%S", def: "~/Pictures/Screenshots/Screenshot from %Y-%m-%d %H-%M-%S.png" },
    { key: "environment", kind: "env", group: "Biến môi trường", label: "Biến môi trường", desc: "Đặt cho mọi app niri mở; null = bỏ biến đó" },
    { key: "cursor.hide-when-typing", kind: "flag", group: "Con trỏ", label: "Ẩn con trỏ khi gõ phím", desc: "Hiện lại khi di chuột" },
    { key: "cursor.hide-after-inactive-ms", kind: "int", group: "Con trỏ", label: "Ẩn con trỏ khi để yên", desc: "Sau bao nhiêu ms không di chuột", min: 500, max: 30000, step: 500, def: 3000 },
    { key: "blur.passes", kind: "int", group: "Làm mờ (blur)", label: "Số lượt", desc: "Nhiều lượt = mờ mạnh hơn, tốn GPU hơn", min: 1, max: 6, def: 3 },
    { key: "blur.offset", kind: "float", group: "Làm mờ (blur)", label: "Khoảng lấy mẫu", desc: "Khoảng cách mỗi lượt", min: 0, max: 10, step: 0.1, def: 3 },
    { key: "blur.noise", kind: "float", group: "Làm mờ (blur)", label: "Hạt nhiễu", desc: "Phủ lớp hạt cho đỡ loang", min: 0, max: 0.2, step: 0.01, def: 0.02 },
    { key: "blur.saturation", kind: "float", group: "Làm mờ (blur)", label: "Độ bão hoà", desc: "Tăng màu phía sau lớp mờ", min: 0, max: 3, step: 0.05, def: 1.5 },
    { key: "overview.zoom", kind: "float", group: "Tổng quan", label: "Thu nhỏ trong tổng quan", desc: "Tỉ lệ workspace khi mở tổng quan", min: 0.1, max: 0.75, step: 0.05, def: 0.5 },
    { key: "overview.backdrop-color", kind: "color", group: "Tổng quan", label: "Màu nền tổng quan", desc: "Phía sau các workspace", def: "#262626" },
    { key: "hotkey-overlay.skip-at-startup", kind: "flag", group: "Khác", label: "Không hiện bảng phím tắt khi khởi động", desc: "Bảng phím tắt của niri lúc mới đăng nhập" },
    { key: "hotkey-overlay.hide-not-bound", kind: "flag", group: "Khác", label: "Bảng phím tắt bỏ lệnh chưa gán", desc: "Chỉ liệt kê các phím đã gán" },
    { key: "clipboard.disable-primary", kind: "flag", group: "Khác", label: "Tắt clipboard chọn-là-chép", desc: "Bôi đen không tự chép, chuột giữa không dán" },
    { key: "config-notification.disable-failed", kind: "flag", group: "Khác", label: "Không báo lỗi cấu hình niri", desc: "Ẩn thông báo đỏ khi cấu hình có lỗi" },
    { key: "xwayland-satellite.off", kind: "flag", group: "Khác", label: "Tắt Xwayland", desc: "App X11 cũ sẽ không chạy" }
];

const kOf = k => k || K0;
const pathOf = it => it.key.split(".");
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
function num(raw) { const n = Number(unq(raw)); return isFinite(n) ? n : 0; }
function flt(v) { const n = Number(v); return Number.isInteger(n) ? n.toFixed(1) : String(Math.round(n * 100000) / 100000); }
function str(v) { return JSON.stringify(String(v)); }

function readItem(tree, it, k) {
    const n = kOf(k).find(tree, pathOf(it));
    if (it.kind === "flag") return !!n;
    if (!n) return undefined;
    switch (it.kind) {
    case "int": case "float": return num(n.args[0]);
    case "bool": return n.args[0] === "true" || n.args[0] === "#true";
    case "path": return n.args[0] === "null" ? null : unq(n.args[0]);
    case "xy": return { x: num(n.props.x ?? 0), y: num(n.props.y ?? 0) };
    case "widths": return (n.children || []).map(c => ({ kind: c.name, v: num(c.args[0]) }));
    case "env": return (n.children || []).map(c => [c.name, c.args[0] === "null" ? null : unq(c.args[0])]);
    default: return unq(n.args[0]);
    }
}

function read(text, schema, k) {
    const tree = kOf(k).parse(String(text || ""));
    const o = {};
    for (const it of schema) o[it.key] = readItem(tree, it, k);
    return o;
}

function ensure(text, path, k) {
    const K = kOf(k);
    let s = String(text);
    for (let i = 1; i <= path.length; i++) {
        const p = path.slice(0, i);
        if (K.find(K.parse(s), p)) continue;
        if (i === 1) s = s.replace(/\s*$/, "") + (s.trim() ? "\n\n" : "") + p[0] + " {}\n";
        else s = K.add(s, path.slice(0, i - 1), p[i - 1] + " {}");
    }
    return s;
}

function write(text, it, v, k) {
    const K = kOf(k);
    const path = pathOf(it), parent = path.slice(0, -1), name = path[path.length - 1];
    const s = String(text);
    const has = !!K.find(K.parse(s), path);
    if (v === undefined || (it.kind === "flag" && !v)) {
        if (!has) return s;
        let t = K.remove(s, path);
        for (let up = parent; up.length > 1; up = up.slice(0, -1)) {
            const n = K.find(K.parse(t), up);
            if (!n || n.children.length || n.args.length || (n.open >= 0 && t.slice(n.open + 1, n.close).trim())) break;
            t = K.remove(t, up);
        }
        return t;
    }
    if (it.kind === "widths") {
        let t = ensure(s, path, k), n;
        while ((n = K.find(K.parse(t), path)) && n.children && n.children.length) t = K.remove(t, path.concat([n.children[0].name]));
        for (const w of v) t = K.add(t, path, (w.kind === "fixed" ? "fixed " + Math.round(w.v) : "proportion " + flt(w.v)));
        return t;
    }
    let raw;
    switch (it.kind) {
    case "flag": raw = ""; break;
    case "int": raw = String(Math.round(v)); break;
    case "bool": raw = v ? "true" : "false"; break;
    case "float": raw = flt(v); break;
    case "path": raw = v === null ? "null" : str(v); break;
    case "xy": raw = "x=" + Math.round(v.x) + " y=" + Math.round(v.y); break;
    default: raw = str(v);
    }
    if (has) return it.kind === "flag" ? s : K.setValue(s, path, raw);
    if (!parent.length) return s.replace(/\s*$/, "") + (s.trim() ? "\n" : "") + name + (raw ? " " + raw : "") + "\n";
    return K.add(ensure(s, parent, k), parent, name + (raw ? " " + raw : ""));
}

function envSet(text, name, value, k) {
    const K = kOf(k);
    const raw = value === null ? "null" : str(value);
    const s = ensure(text, ["environment"], k);
    if (K.find(K.parse(s), ["environment", name])) return K.setValue(s, ["environment", name], raw);
    return K.add(s, ["environment"], name + " " + raw);
}
function envRemove(text, name, k) { return kOf(k).remove(String(text), ["environment", name]); }

if (typeof module !== "undefined") module.exports = { LAYOUT, MISC, INPUT, read, write, envSet, envRemove };
