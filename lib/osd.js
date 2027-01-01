function imLabel(tooltip) {
    const t = String(tooltip || "").trim();
    return /^input method$/i.test(t) ? "" : t.replace(/^Keyboard\s*-\s*/i, "");
}
function imChanged(last, now) {
    const a = imLabel(last), b = imLabel(now);
    return !!a && !!b && a !== b;
}

const IM_SH = 'fcitx5-remote; fcitx5-remote -n; busctl --user --json=short call org.fcitx.Fcitx5 /controller org.fcitx.Fcitx.Controller1 FullInputMethodGroupInfo s "$(fcitx5-remote -q)"';
function imName(text) {
    const [state, im, info] = String(text || "").split("\n");
    let data;
    try { data = JSON.parse(info).data; } catch (e) { return ""; }
    if (!im || !Array.isArray(data) || !Array.isArray(data[4])) return "";
    const at = data[4].findIndex(x => x[0] === im);
    const byPassword = state === "2" && im === "keyboard-" + data[2] && at < 1;
    return at < 0 || byPassword ? "" : String(data[4][at][1]);
}

const LOGGED = ["im", "layout", "caps", "num"];

const POWER = { "power-saver": ["energy_savings_leaf", "Tiết kiệm pin"], balanced: ["balance", "Cân bằng"], performance: ["speed", "Hiệu năng"] };
function toggleInfo(kind, v, way) {
    const onOff = b => (b ? "Bật" : "Tắt");
    switch (kind) {
    case "touchpad": return { icon: "touchpad_mouse", label: "Touchpad", value: onOff(!v), on: !v };
    case "dnd": return { icon: v ? "do_not_disturb_on" : "do_not_disturb_off", label: "Không làm phiền", value: onOff(v), on: !!v, from: v && way || "" };
    case "caffeine": return { icon: "coffee", label: "Giữ màn hình sáng", value: onOff(v), on: !!v };
    case "airplane": return { icon: v ? "airplanemode_active" : "airplanemode_inactive", label: "Chế độ máy bay", value: onOff(v), on: !!v };
    case "power": { const p = POWER[v] || ["bolt", ""]; return { icon: p[0], label: "Chế độ nguồn", value: p[1], on: true }; }
    case "workspace": return { icon: "view_carousel", label: "Workspace", value: v ? String(v.idx) + (v.name ? " · " + v.name : "") : "", on: true };
    }
    return null;
}
const TOGGLES = { touchpad: true, power: true, dnd: true, workspace: false, caffeine: true, airplane: true };
function toggles(c) {
    const o = c && typeof c === "object" ? c : {}, out = {};
    for (const k in TOGGLES) out[k] = typeof o[k] === "boolean" ? o[k] : TOGGLES[k];
    return out;
}

if (typeof module !== "undefined") module.exports = { LOGGED, IM_SH, imLabel, imChanged, imName, toggleInfo, toggles, TOGGLES };
