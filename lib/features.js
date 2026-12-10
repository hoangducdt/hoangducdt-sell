// Big optional parts of the shell that can be turned off whole (3.4 of the community review: a shell
// with fewer moving parts for those who want it). Off = never created (shell.qml loads each through a
// LazyLoader bound to it: no window, no timer, no process, no memory), its panel never opens
// (ShellState), its bar button hidden. Settings → Chung → Tính năng. Config: features.<id> (default on).
// The rest of the shell is already switchable piece by piece: bar modules (drag in/out), desktop
// widgets, dock, OSD, screen corners, sounds, idle, wallpaper video…

const FEATURES = [
    { id: "ai", panel: "ai", icon: "smart_toy", label: "Trợ lý AI",
      desc: "Panel trò chuyện với AI (Ollama trên máy hoặc dịch vụ bạn cấu hình) và nút của nó trên bar" },
    { id: "dashboard", panel: "dashboard", icon: "dashboard", label: "Bảng điều khiển",
      desc: "Panel giữa bar: tổng quan, media (lời bài hát, bộ cân bằng), hiệu năng, thời tiết" },
    { id: "quickactions", panel: "quickactions", icon: "construction", label: "Công cụ nhanh",
      desc: "Panel hẹn giờ, Pomodoro, ghi chú, ghi màn hình và nút của nó trên bar" },
    { id: "cheatsheet", panel: "cheatsheet", icon: "keyboard", label: "Bảng phím tắt",
      desc: "Bảng liệt kê phím tắt của niri và shell" }
];

// a feature is on unless set false (a config without the key, an older one: on)
function on(cfg, id) {
    return !(cfg && typeof cfg === "object" && cfg[id] === false);
}

// may this panel open? ("media" lives in the dashboard)
function panelOn(cfg, panel) {
    const p = panel === "media" ? "dashboard" : panel;
    for (const f of FEATURES) if (f.panel === p) return on(cfg, f.id);
    return true;
}

if (typeof module !== "undefined") module.exports = { FEATURES, on, panelOn };
