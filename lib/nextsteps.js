const STEPS = {
    "quickshell-rebuild": { icon: "build", title: "Build lại Quickshell",
        desc: "Quickshell được build trên bản Qt khác bản đang cài nên shell có thể bị crash. Máy tự build lại ở nền sau mỗi lần cập nhật Qt; bước này còn hiện nghĩa là lần đó chưa xong hoặc bị lỗi. Build lại ngay — mở trong terminal, cần mật khẩu.",
        dot: ["scripts/rebuild-quickshell.sh"] },
    "quickshell-rebuild-git": { icon: "build", title: "Build lại Quickshell",
        desc: "Quickshell (bản git từ AUR) được build trên bản Qt khác bản đang cài nên shell có thể bị crash. Bản git không tự build lại sau khi cập nhật Qt (gói AUR không bao giờ được build tự động). Build lại ngay — mở trong terminal, cần mật khẩu, vài phút.",
        dot: ["scripts/rebuild-quickshell.sh"] },
    "ollama-model": { icon: "smart_toy", title: "Tải model cho AI (Ollama)",
        desc: "Ollama chưa có model nào nên tab AI chưa trả lời được. Tải model nhỏ llama3.2 (~2 GB) — mở trong terminal; muốn model khác: ollama pull <tên>.",
        term: ["ollama", "pull", "llama3.2"],
        check: "ollama list 2>/dev/null | tail -n +2 | grep -q ." },
    "backup-key": { icon: "key", title: "Cất khoá sao lưu ra nơi khác", manual: true,
        desc: "Bản sao lưu hằng ngày được khoá bằng ~/.config/hoangducdt-dot/backup.key, nằm cùng ổ với thư mục home. Ổ đó hỏng là mất khoá và không mở được bản sao lưu nào: chép tệp này vào USB hoặc trình quản lý mật khẩu, rồi bấm Đã làm." },
    "docker-relogin": { icon: "logout", title: "Đăng nhập lại để dùng Docker",
        desc: "Tài khoản này vừa được thêm vào nhóm docker. Đăng xuất rồi đăng nhập lại thì lệnh docker và tab Docker mới dùng được mà không cần sudo; xong thì dòng này tự mất.",
        check: "id -nG | tr ' ' '\\n' | grep -qx docker" },
    "codex-login": { icon: "terminal", title: "Đăng nhập Codex",
        desc: "Codex chưa đăng nhập nên chưa dùng được (kể cả ở tab AI). Đăng nhập bằng tài khoản ChatGPT hoặc API key — mở trong terminal.",
        term: ["codex", "login"],
        check: "codex login status >/dev/null 2>&1" },
    "claude-login": { icon: "terminal", title: "Đăng nhập Claude Code",
        desc: "Claude Code chưa đăng nhập nên chưa dùng được (kể cả ở tab AI). Mở trong terminal rồi làm theo hướng dẫn đăng nhập; xong thì gõ /exit.",
        term: ["claude"],
        check: "[ -s \"$HOME/.claude/.credentials.json\" ]" },
    "gh-login": { icon: "terminal", title: "Đăng nhập GitHub CLI",
        desc: "GitHub CLI (gh) chưa đăng nhập. Đăng nhập tài khoản GitHub — mở trong terminal.",
        term: ["gh", "auth", "login"],
        check: "gh auth status >/dev/null 2>&1" },
    "gh-codeql": { icon: "download", title: "Cài CodeQL (gh codeql)",
        desc: "Để quét mã bằng CodeQL trên máy trước khi đẩy lên GitHub (scripts/codeql.sh của shell và bộ cài, như bước CodeQL của CI): cài tiện ích gh codeql rồi tải CodeQL CLI của nó (~400 MB) — mở trong terminal; cần đăng nhập GitHub CLI trước.",
        term: ["sh", "-c", "{ gh extension list | grep -q github/gh-codeql || gh extension install github/gh-codeql; } && gh codeql version"],
        check: "ls \"${XDG_DATA_HOME:-$HOME/.local/share}\"/gh/extensions/gh-codeql/dist/release/*/codeql >/dev/null 2>&1" },
    "antigravity-login": { icon: "terminal", title: "Đăng nhập Antigravity CLI",
        desc: "Antigravity CLI (agy) chưa đăng nhập nên chưa dùng được (kể cả ở tab AI). Mở trong terminal, đăng nhập bằng tài khoản Google rồi thoát (Ctrl+C).",
        term: ["agy"],
        check: "timeout 15 agy models >/dev/null 2>&1", slow: true },
    "playwright-browser": { icon: "download", title: "Tải trình duyệt cho playwright-cli",
        desc: "playwright-cli cần tải trình duyệt Chromium của nó một lần (vài trăm MB) — mở trong terminal.",
        term: ["playwright-cli", "install-browser"],
        check: "ls -d \"$HOME\"/.cache/ms-playwright/chromium* >/dev/null 2>&1" },
    "sell-onedrive-login": { icon: "cloud", title: "Đăng nhập OneDrive",
        desc: "OneDrive đã cài nhưng chưa đăng nhập. Đăng nhập ở Cài đặt → Ngày giờ & khởi động → Ổ mạng & đám mây (trình duyệt mở ra, mã đăng nhập được chép sẵn).",
        check: "[ -s \"${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt/onedrive/token.json\" ] || ! [ -x \"$HOME/.local/bin/sell-onedrive\" ]" },
    "sell-gdrive-login": { icon: "add_to_drive", title: "Đăng nhập Google Drive",
        desc: "Google Drive đã cài nhưng chưa đăng nhập. Đăng nhập ở Cài đặt → Ngày giờ & khởi động → Ổ mạng & đám mây (trang đăng nhập Google mở trong trình duyệt; Google báo ứng dụng chưa được xác minh thì bấm Nâng cao rồi Đi tới Sell).",
        check: "[ -s \"${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt/gdrive/token.json\" ] || ! [ -f \"${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user/sell-gdrive.service\" ]" },
    "fingerprint-enroll": { icon: "fingerprint", title: "Đăng ký vân tay",
        desc: "Máy có đầu đọc vân tay nhưng chưa đăng ký ngón nào. Đăng ký ở Cài đặt → Thông báo & Nguồn → Nguồn & nghỉ (mục vân tay); sau đó mở khoá màn hình bằng vân tay được.",
        check: "fprintd-list \"$(id -un)\" 2>/dev/null | grep -q '#[0-9]'" },
    "quickshell-rebuild-manual": { icon: "build", title: "Build lại Quickshell",
        desc: "Quickshell được build trên bản Qt khác bản đang cài nên shell có thể bị crash, và máy không có dịch vụ build lại của bộ cài hoangducdt-dot. Bản git: paru -S --rebuild quickshell-git. Gói quickshell của repo: chờ bản build trên Qt này, hoặc chuyển sang bản git (paru -S quickshell-git)." },
    "quickshell-version": { icon: "warning", title: "Quickshell không phải bản 0.3",
        desc: "Shell viết cho Quickshell 0.3.2; bản đang chạy khác nên một số phần có thể lỗi. Cài lại bản 0.3.2 (pacman còn giữ bản cũ trong bộ nhớ đệm), rồi bật tuỳ chọn “Ghim Quickshell” của bộ cài để nó không bị nâng lên nữa." }
};

function qsUnsupported(line) {
    const m = /(\d+)\.(\d+)\.(\d+)/.exec(String(line ?? ""));
    if (!m) return null;
    return m[1] === "0" && m[2] === "3" ? null : m[0];
}

function qtMismatch(builtLine, pacmanLine) {
    const built = (String(builtLine ?? "").match(/^6\.\d+\.\d+$/m) || [""])[0];
    const m = /^qt6-base\s+(?:\d+:)?(6\.\d+\.\d+)/m.exec(String(pacmanLine ?? ""));
    if (!built || !m || built === m[1]) return null;
    return { built, installed: m[1] };
}

function found(content, qt, git, qsv, manual) {
    let t = String(content ?? "");
    if (qt && (git || manual)) t = without(t, "quickshell-rebuild");
    const step = manual ? "quickshell-rebuild-manual" : git ? "quickshell-rebuild-git" : "quickshell-rebuild";
    return t + (qt ? "\n" + step : "") + (qsv ? "\nquickshell-version" : "");
}

function parse(text) {
    const seen = {}, out = [];
    for (const line of String(text ?? "").split("\n")) {
        const id = line.trim();
        if (!STEPS[id] || seen[id]) continue;
        seen[id] = true;
        out.push(Object.assign({ id }, STEPS[id]));
    }
    return out;
}

function without(text, id) {
    const lines = String(text ?? "").split("\n").filter(l => l.trim() !== "" && l.trim() !== id);
    return lines.length ? lines.join("\n") + "\n" : "";
}

function checkArgv(steps) {
    const parts = [];
    for (const st of steps || []) {
        const s = STEPS[st && st.id];
        if (s && s.check) parts.push("if " + s.check + "; then echo " + st.id + "; fi");
    }
    return parts.length ? ["sh", "-c", parts.join("\n")] : null;
}
const SLOW_EVERY = 10 * 60 * 1000;
function due(steps, last, now) {
    return (steps || []).filter(st => {
        const s = STEPS[st && st.id];
        if (!s || !s.slow) return true;
        if (last[st.id] !== undefined && now - last[st.id] < SLOW_EVERY) return false;
        last[st.id] = now;
        return true;
    });
}
function doneIds(text) {
    return String(text ?? "").split("\n").map(l => l.trim()).filter(id => STEPS[id] && STEPS[id].check);
}

const _M = (typeof require !== "undefined") ? require("./maintenance.js") : null;
function command(id, o) {
    const s = STEPS[id];
    o = o || {};
    if (!s) return null;
    if (s.gui) return s.gui.slice();
    const inTerm = o.inTerminal || (_M ? _M.inTerminal : null);
    if (s.term) return inTerm && (o.termArgv || _M) ? inTerm(o.terminal || "kitty", o.closeText || "", s.term.slice(), o.termArgv) : null;
    if (!s.dot || !o.dot) return null;
    const inTerminal = o.inTerminal || (_M ? _M.inTerminal : null);
    if (!inTerminal || (!o.termArgv && !_M)) return null;
    return inTerminal(o.terminal || "kitty", o.closeText || "", [o.dot + "/" + s.dot[0], ...s.dot.slice(1)], o.termArgv);
}

function qtRecheck(content, qt) {
    return !!qt || String(content || "").split("\n").indexOf("quickshell-rebuild") >= 0;
}

if (typeof module !== "undefined") module.exports = { due, SLOW_EVERY, qtRecheck, STEPS, found, parse, without, command, qtMismatch, qsUnsupported, checkArgv, doneIds };
