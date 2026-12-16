// OSD helpers. fcitx5's tray item tooltip names the current input method
// ("Keyboard - English (US)", "Lotus"…) — or just "Input Method" while no text field has focus.
function imLabel(tooltip) {
    const t = String(tooltip || "").trim();
    return /^input method$/i.test(t) ? "" : t.replace(/^Keyboard\s*-\s*/i, "");
}
// a real switch between two named input methods (not startup, focus leaving, or fcitx5 quitting)
function imChanged(last, now) {
    const a = imLabel(last), b = imLabel(now);
    return !!a && !!b && a !== b;
}

// 6.50: the OSD for toggles. Labels in Vietnamese (I18n.tr'd in QML). → null for an unknown kind
const POWER = { "power-saver": ["energy_savings_leaf", "Tiết kiệm pin"], balanced: ["balance", "Cân bằng"], performance: ["speed", "Hiệu năng"] };
function toggleInfo(kind, v) {
    const onOff = b => (b ? "Bật" : "Tắt");
    switch (kind) {
    case "touchpad": return { icon: "touchpad_mouse", label: "Touchpad", value: onOff(!v), on: !v };   // v: touchpad.off
    case "dnd": return { icon: v ? "do_not_disturb_on" : "do_not_disturb_off", label: "Không làm phiền", value: onOff(v), on: !!v };
    case "caffeine": return { icon: "coffee", label: "Giữ màn hình sáng", value: onOff(v), on: !!v };
    case "airplane": return { icon: v ? "airplanemode_active" : "airplanemode_inactive", label: "Chế độ máy bay", value: onOff(v), on: !!v };
    case "power": { const p = POWER[v] || ["bolt", ""]; return { icon: p[0], label: "Chế độ nguồn", value: p[1], on: true }; }
    case "workspace": return { icon: "view_carousel", label: "Workspace", value: v ? String(v.idx) + (v.name ? " · " + v.name : "") : "", on: true };
    }
    return null;
}
// osd.toggles: which of them pop (workspace off unless asked: it would pop on every switch)
const TOGGLES = { touchpad: true, power: true, dnd: true, workspace: false, caffeine: true, airplane: true };
function toggles(c) {
    const o = c && typeof c === "object" ? c : {}, out = {};
    for (const k in TOGGLES) out[k] = typeof o[k] === "boolean" ? o[k] : TOGGLES[k];
    return out;
}

if (typeof module !== "undefined") module.exports = { imLabel, imChanged, toggleInfo, toggles, TOGGLES };
