const MAX_SECONDS = 300;

const PROBLEMS = {
    whisper: "Chưa cài whisper.cpp — cài ở Cài đặt → Trợ lý AI → Giọng nói",
    model: "Chưa tải model nhận giọng nói — tải ở Cài đặt → Trợ lý AI → Giọng nói",
    aioff: "Nhận giọng nói qua API cần bật Trợ lý AI; hoặc chọn “Trên máy”",
    key: "Chưa lưu khoá API OpenAI — lưu ở Cài đặt → Trợ lý AI, hoặc chọn “Trên máy”"
};
const WHY = {
    "": "Đã chép vào clipboard",
    focus: "Đã chép vào clipboard — cửa sổ đang dùng đã đổi",
    nowindow: "Đã chép vào clipboard — lúc bắt đầu không có cửa sổ nào",
    locked: "Đã chép vào clipboard — màn hình đã khoá",
    prompt: "Đã chép vào clipboard — đang hỏi mật khẩu",
    wtype: "Đã chép vào clipboard — cần wtype để tự gõ",
    failed: "Đã chép vào clipboard — không gõ được vào cửa sổ"
};

function problem(o) {
    if (o.engine === "openai") return !o.aiOn ? "aioff" : !o.hasKey ? "key" : "";
    return !o.hasWhisper ? "whisper" : !o.hasModel ? "model" : "";
}

function clean(text) {
    return String(text || "").replace(/[\s\u2028\u2029\u0085]+/g, " ").replace(/[\u0000-\u001f\u007f-\u009f]/g, "").replace(/ {2,}/g, " ").trim();
}

function plan(o) {
    if (!o.text) return { how: "none", why: "" };
    if (o.to === "copy") return { how: "copy", why: "" };
    if (o.locked) return { how: "copy", why: "locked" };
    if (o.polkit) return { how: "copy", why: "prompt" };
    if (!(o.target >= 0)) return { how: "copy", why: "nowindow" };
    if (o.panel || o.focused !== o.target) return { how: "copy", why: "focus" };
    if (!o.wtype) return { how: "copy", why: "wtype" };
    return { how: "type", why: "" };
}

function whenBlocked(phase) { return phase === "listening" ? "stop" : phase === "checking" || phase === "starting" ? "cancel" : ""; }

function typeArgv(text) { return ["wtype", "--", text]; }

function keyOf(binds) {
    for (const b of binds || []) if (b.action === "dictation toggle") return b.key;
    return "";
}

if (typeof module !== "undefined") module.exports = { MAX_SECONDS, PROBLEMS, WHY, problem, clean, plan, whenBlocked, typeArgv, keyOf };
