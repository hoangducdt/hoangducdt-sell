const FEATURES = [
    { id: "ai", panel: "ai", icon: "smart_toy", label: "Trợ lý AI",
      desc: "Bảng trò chuyện với AI (Ollama trên máy hoặc dịch vụ bạn cấu hình) và nút của nó trên thanh trạng thái" },
    { id: "dashboard", panel: "dashboard", icon: "dashboard", label: "Bảng điều khiển",
      desc: "Bảng giữa thanh trạng thái: tổng quan, media (lời bài hát, bộ cân bằng), hiệu năng, thời tiết" },
    { id: "quickactions", panel: "quickactions", icon: "construction", label: "Công cụ nhanh",
      desc: "Bảng hẹn giờ, Pomodoro, ghi chú, ghi màn hình và nút của nó trên thanh trạng thái" },
    { id: "cheatsheet", panel: "cheatsheet", icon: "keyboard", label: "Bảng phím tắt",
      desc: "Bảng liệt kê phím tắt của niri và shell" }
];

function on(cfg, id) {
    return !(cfg && typeof cfg === "object" && cfg[id] === false);
}

function panelOn(cfg, panel) {
    const p = panel === "media" ? "dashboard" : panel;
    for (const f of FEATURES) if (f.panel === p) return on(cfg, f.id);
    return true;
}

if (typeof module !== "undefined") module.exports = { FEATURES, on, panelOn };
