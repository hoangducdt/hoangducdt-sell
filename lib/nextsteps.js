// What the installer couldn't do by itself (it runs without a browser or keyboard: a sign-in, a
// model to download…) — 4.16.1, audit 3 R4#2/R3#4. The installer writes one id per line to
// ${XDG_STATE_HOME:-~/.local/state}/hoangducdt-dot/next-steps (hoangducdt-dot lib/common.sh
// next_step); the shell shows them (Settings → About) with its own words and builds the command.
// The file holds ids only: an unknown id (a newer installer) is skipped, never run.

const STEPS = {
    "quickshell-rebuild": { icon: "build", title: "Build lại Quickshell",
        desc: "Quickshell được build trên bản Qt khác bản đang cài nên shell có thể bị crash. Máy tự build lại ở nền sau mỗi lần cập nhật Qt; bước này còn hiện nghĩa là lần đó chưa xong hoặc bị lỗi. Build lại ngay — mở trong terminal, cần mật khẩu.",
        dot: ["scripts/rebuild-quickshell.sh"] },
    // the same on quickshell-git (the AUR's): nothing rebuilds it by itself — an AUR PKGBUILD never
    // runs unattended (hoangducdt-dot's Qt hook rebuilds only the repo's packaging)
    "quickshell-rebuild-git": { icon: "build", title: "Build lại Quickshell",
        desc: "Quickshell (bản git từ AUR) được build trên bản Qt khác bản đang cài nên shell có thể bị crash. Bản git không tự build lại sau khi cập nhật Qt (gói AUR không bao giờ được build tự động). Build lại ngay — mở trong terminal, cần mật khẩu, vài phút.",
        dot: ["scripts/rebuild-quickshell.sh"] },
    // the Ollama part installs no model (it may be big, the choice is the person's): the AI tab needs
    // one — pulled in a terminal (its progress shown there); done once ollama lists one (audit 5 R4#5)
    "ollama-model": { icon: "smart_toy", title: "Tải model cho AI (Ollama)",
        desc: "Ollama chưa có model nào nên tab AI chưa trả lời được. Tải model nhỏ llama3.2 (~2 GB) — mở trong terminal; muốn model khác: ollama pull <tên>.",
        term: ["ollama", "pull", "llama3.2"],
        check: "ollama list 2>/dev/null | tail -n +2 | grep -q ." },
    // the backups' key sits on the home disk (hoangducdt-dot 77-backup): losing that disk loses every
    // backup with it. Nothing can check a copy was made elsewhere: marked done by hand (audit 6 R4 F3)
    "backup-key": { icon: "key", title: "Cất khoá sao lưu ra nơi khác", manual: true,
        desc: "Bản sao lưu hằng ngày được khoá bằng ~/.config/hoangducdt-dot/backup.key, nằm cùng ổ với thư mục home. Ổ đó hỏng là mất khoá và không mở được bản sao lưu nào: chép tệp này vào USB hoặc trình quản lý mật khẩu, rồi bấm Đã làm." },
    // sign-ins and downloads the install can't do without the person (hoangducdt-dot 60-dev, 81-claude,
    // 82-codex, 94-fingerprint) — they were only lines in its log (audit 7 R4#F9); each one gone by
    // itself once done
    "codex-login": { icon: "terminal", title: "Đăng nhập Codex",
        desc: "Codex chưa đăng nhập nên chưa dùng được (kể cả ở tab AI). Đăng nhập bằng tài khoản ChatGPT hoặc API key — mở trong terminal.",
        term: ["codex", "login"],
        check: "codex login status >/dev/null 2>&1" },
    // (Claude Code keeps its sign-in in ~/.claude/.credentials.json on Linux; it asks to sign in on its
    // first start)
    "claude-login": { icon: "terminal", title: "Đăng nhập Claude Code",
        desc: "Claude Code chưa đăng nhập nên chưa dùng được (kể cả ở tab AI). Mở trong terminal rồi làm theo hướng dẫn đăng nhập; xong thì gõ /exit.",
        term: ["claude"],
        check: "[ -s \"$HOME/.claude/.credentials.json\" ]" },
    "gh-login": { icon: "terminal", title: "Đăng nhập GitHub CLI",
        desc: "GitHub CLI (gh) chưa đăng nhập. Đăng nhập tài khoản GitHub — mở trong terminal.",
        term: ["gh", "auth", "login"],
        check: "gh auth status >/dev/null 2>&1" },
    // CodeQL on this machine (scripts/codeql.sh, the CI's code scanning before a push): the gh extension,
    // then its CLI (~400 MB, downloaded by its first run — shown in the terminal); done once that CLI is
    // there (the extension alone downloads it at the next call: not a check to run every few seconds)
    "gh-codeql": { icon: "download", title: "Cài CodeQL (gh codeql)",
        desc: "Để quét mã bằng CodeQL trên máy trước khi đẩy lên GitHub (scripts/codeql.sh của shell và bộ cài, như bước CodeQL của CI): cài tiện ích gh codeql rồi tải CodeQL CLI của nó (~400 MB) — mở trong terminal; cần đăng nhập GitHub CLI trước.",
        term: ["sh", "-c", "{ gh extension list | grep -q github/gh-codeql || gh extension install github/gh-codeql; } && gh codeql version"],
        check: "ls \"${XDG_DATA_HOME:-$HOME/.local/share}\"/gh/extensions/gh-codeql/dist/release/*/codeql >/dev/null 2>&1" },
    // (agy keeps its Google sign-in in the keyring; "agy models" asks the server, so it fails until signed
    // in — capped: it may wait on the network or the keyring — audit 8 R4#M2)
    "antigravity-login": { icon: "terminal", title: "Đăng nhập Antigravity CLI",
        desc: "Antigravity CLI (agy) chưa đăng nhập nên chưa dùng được (kể cả ở tab AI). Mở trong terminal, đăng nhập bằng tài khoản Google rồi thoát (Ctrl+C).",
        term: ["agy"],
        check: "timeout 15 agy models >/dev/null 2>&1", slow: true },
    "playwright-browser": { icon: "download", title: "Tải trình duyệt cho playwright-cli",
        desc: "playwright-cli cần tải trình duyệt Chromium của nó một lần (vài trăm MB) — mở trong terminal.",
        term: ["playwright-cli", "install-browser"],
        check: "ls -d \"$HOME\"/.cache/ms-playwright/chromium* >/dev/null 2>&1" },
    // Sell's OneDrive installed (hoangducdt-dot 76-onedrive) and never signed in — a new id: "onedrive-login"
    // was the old client's and stays skipped. Done once the daemon keeps a sign-in (its token file) or when
    // Sell's OneDrive is not installed (audit 11 R4#4)
    "sell-onedrive-login": { icon: "cloud", title: "Đăng nhập OneDrive",
        desc: "OneDrive đã cài nhưng chưa đăng nhập. Đăng nhập ở Cài đặt → Ngày giờ & khởi động → Ổ mạng & đám mây (trình duyệt mở ra, mã đăng nhập được chép sẵn).",
        check: "[ -s \"${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt/onedrive/token.json\" ] || ! [ -x \"$HOME/.local/bin/sell-onedrive\" ]" },
    // the same for Google Drive (hoangducdt-dot 78-gdrive): signed in = its token file (with the token in the
    // keyring, the file says so: it is there either way). The keyring is not asked — every 8 s a locked one
    // opened its unlock box, and an entry left by a removed state was taken for a sign-in (audit 6.160.8 R4-F5)
    "sell-gdrive-login": { icon: "add_to_drive", title: "Đăng nhập Google Drive",
        desc: "Google Drive đã cài nhưng chưa đăng nhập. Đăng nhập ở Cài đặt → Ngày giờ & khởi động → Ổ mạng & đám mây (trang đăng nhập Google mở trong trình duyệt; Google báo ứng dụng chưa được xác minh thì bấm Nâng cao rồi Đi tới Sell).",
        check: "[ -s \"${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt/gdrive/token.json\" ] || ! [ -f \"${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user/sell-gdrive.service\" ]" },
    // (fprintd-list prints " - #0: right-index-finger" for each finger enrolled — lib/fprint.js)
    "fingerprint-enroll": { icon: "fingerprint", title: "Đăng ký vân tay",
        desc: "Máy có đầu đọc vân tay nhưng chưa đăng ký ngón nào. Đăng ký ở Cài đặt → Thông báo & Nguồn → Nguồn & nghỉ (mục vân tay); sau đó mở khoá màn hình bằng vân tay được.",
        check: "fprintd-list \"$(id -un)\" 2>/dev/null | grep -q '#[0-9]'" },
    // no rebuild service (installed without hoangducdt-dot: the AUR package…): nothing rebuilds it, and
    // there is no script to run — the words say how (audit 5 R3#10, R4#4)
    "quickshell-rebuild-manual": { icon: "build", title: "Build lại Quickshell",
        desc: "Quickshell được build trên bản Qt khác bản đang cài nên shell có thể bị crash, và máy không có dịch vụ build lại của bộ cài hoangducdt-dot. Bản git: paru -S --rebuild quickshell-git. Gói quickshell của repo: chờ bản build trên Qt này, hoặc chuyển sang bản git (paru -S quickshell-git)." },
    // found by the shell itself (qsUnsupported): the shell is written for Quickshell 0.3.2 — another
    // release (an upgrade, quickshell-git) may break parts of it; gone again once back on 0.3
    "quickshell-version": { icon: "warning", title: "Quickshell không phải bản 0.3",
        desc: "Shell viết cho Quickshell 0.3.2; bản đang chạy khác nên một số phần có thể lỗi. Cài lại bản 0.3.2 (pacman còn giữ bản cũ trong bộ nhớ đệm), rồi bật tuỳ chọn “Ghim Quickshell” của bộ cài để nó không bị nâng lên nữa." }
};

// The Quickshell release running ("qs --version" first line): the version when it is not 0.3.x
// (the shell's own target), else null — unknown output = no warning
function qsUnsupported(line) {
    const m = /(\d+)\.(\d+)\.(\d+)/.exec(String(line ?? ""));
    if (!m) return null;
    return m[1] === "0" && m[2] === "3" ? null : m[0];
}

// the Qt quickshell was built on (a "6.x.y" among its binary's strings) vs the qt6-base installed
// ("qt6-base 6.12.1-1"): { built, installed } when they differ, else null (unknown = no warning)
function qtMismatch(builtLine, pacmanLine) {
    const built = (String(builtLine ?? "").match(/^6\.\d+\.\d+$/m) || [""])[0];
    const m = /^qt6-base\s+(?:\d+:)?(6\.\d+\.\d+)/m.exec(String(pacmanLine ?? ""));
    if (!built || !m || built === m[1]) return null;
    return { built, installed: m[1] };
}

// the text to list: the installer's ids, then what the shell found itself — quickshell built on
// another Qt (qt: qtMismatch's result; git: quickshell-git installed, its own step in place of the
// installer's "quickshell-rebuild"; manual: no rebuild service here — words only, no button) and a
// Quickshell release other than 0.3 (qsv)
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

// the file without one id (other lines, unknown ones too, kept as they are)
function without(text, id) {
    const lines = String(text ?? "").split("\n").filter(l => l.trim() !== "" && l.trim() !== id);
    return lines.length ? lines.join("\n") + "\n" : "";
}

// Each step is found done by itself (no "done" button): a fixed check per step, run by the shell;
// "quickshell-rebuild" by qtMismatch. One sh script for the steps listed, printing the ids done.
// The script text comes only from STEPS (the file's ids pick among them, never reach the text).
function checkArgv(steps) {
    const parts = [];
    for (const st of steps || []) {
        const s = STEPS[st && st.id];
        if (s && s.check) parts.push("if " + s.check + "; then echo " + st.id + "; fi");
    }
    return parts.length ? ["sh", "-c", parts.join("\n")] : null;
}
// a check that asks a server (slow: true) runs at most once in SLOW_EVERY ms — the others each time;
// last: { id: ms of its last run }, updated for those returned (audit 9)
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
// ids printed by that script that are known steps
function doneIds(text) {
    return String(text ?? "").split("\n").map(l => l.trim()).filter(id => STEPS[id] && STEPS[id].check);
}

// run in a terminal that stays open at the end: lib/maintenance.js inTerminal (one HOLD script for
// both — audit 5 R1#15) with the terminal's own form for a command (lib/launcher.js terminalArgv,
// audit 4 R1#H2): QML passes them as o.inTerminal / o.termArgv, node requires them
const _M = (typeof require !== "undefined") ? require("./maintenance.js") : null;
// argv for a step (null: unknown, or it needs the installer and none was found).
// o: { dot, terminal, closeText, inTerminal, termArgv }
function command(id, o) {
    const s = STEPS[id];
    o = o || {};
    if (!s) return null;
    if (s.gui) return s.gui.slice();
    const inTerm = o.inTerminal || (_M ? _M.inTerminal : null);
    if (s.term) return inTerm && (o.termArgv || _M) ? inTerm(o.terminal || "kitty", o.closeText || "", s.term.slice(), o.termArgv) : null;
    if (!s.dot || !o.dot) return null;       // (a step with nothing to run: its text says what to do)
    const inTerminal = o.inTerminal || (_M ? _M.inTerminal : null);
    if (!inTerminal || (!o.termArgv && !_M)) return null;
    return inTerminal(o.terminal || "kitty", o.closeText || "", [o.dot + "/" + s.dot[0], ...s.dot.slice(1)], o.termArgv);
}

// The Qt check runs again (Settings open) only while it can still change something: the installer
// listed the Qt rebuild step, or a mismatch was found — not every 8 s for nothing (audit 6 R5#P4)
function qtRecheck(content, qt) {
    return !!qt || String(content || "").split("\n").indexOf("quickshell-rebuild") >= 0;
}

if (typeof module !== "undefined") module.exports = { due, SLOW_EVERY, qtRecheck, STEPS, found, parse, without, command, qtMismatch, qsUnsupported, checkArgv, doneIds };
