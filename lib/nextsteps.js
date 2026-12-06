// What the installer couldn't do by itself (it runs without a browser or keyboard: a Microsoft
// sign-in, the rclone drive) — 4.16.1, audit 3 R4#2/R3#4. The installer writes one id per line to
// ${XDG_STATE_HOME:-~/.local/state}/hoangducdt-dot/next-steps (hoangducdt-dot lib/common.sh
// next_step); the shell shows them (Settings → About) with its own words and builds the command.
// The file holds ids only: an unknown id (a newer installer) is skipped, never run.

const STEPS = {
    "onedrive-login": { icon: "cloud", title: "Đăng nhập OneDrive",
        desc: "Mở OneDriveGUI rồi bấm Login để đăng nhập Microsoft — đồng bộ thư mục bắt đầu sau đó.", gui: ["onedrivegui"],
        // signed in: the OneDrive client (or an OneDriveGUI profile of it) holds a refresh token
        check: "find \"$HOME/.config\" -maxdepth 5 -path '*onedrive*' -name refresh_token -size +0c 2>/dev/null | grep -q ." },
    "onedrive-mount": { icon: "cloud_sync", title: "Gắn ổ OneDrive",
        desc: "Kết nối rclone với OneDrive (mở trình duyệt để cho phép) và gắn toàn bộ OneDrive như một ổ đĩa. Mở trong terminal.",
        dot: ["scripts/onedrive.sh", "--mount-only"],
        // scripts/onedrive.sh writes and enables this unit once rclone can read the drive
        check: "systemctl --user is-enabled --quiet rclone-onedrive.service" },
    // also found by the shell itself (qtMismatch): a repo quickshell built on another Qt than the one
    // installed may crash (audit 3 R3#7); gone again once they match
    "quickshell-rebuild": { icon: "build", title: "Build lại Quickshell",
        desc: "Quickshell được build trên bản Qt khác bản đang cài nên shell có thể bị crash. Máy tự build lại ở nền sau mỗi lần cập nhật Qt; bước này còn hiện nghĩa là lần đó chưa xong hoặc bị lỗi (journalctl -u hoangducdt-quickshell-rebuild). Build lại ngay — mở trong terminal, cần mật khẩu.",
        dot: ["scripts/rebuild-quickshell.sh"] },
    // found by the shell itself (qsUnsupported): the shell is written for Quickshell 0.3.2 — another
    // release (an upgrade, quickshell-git) may break parts of it; gone again once back on 0.3
    "quickshell-version": { icon: "warning", title: "Quickshell không phải bản 0.3",
        desc: "Shell viết cho Quickshell 0.3.2; bản đang chạy khác nên một số phần có thể lỗi. Quay về 0.3.2: sudo pacman -U /var/cache/pacman/pkg/quickshell-0.3.2-*.pkg.tar.zst — rồi ghim lại (bộ cài: tuỳ chọn QS_PIN, hoặc thêm quickshell vào IgnorePkg trong /etc/pacman.conf)." }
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
// ids printed by that script that are known steps
function doneIds(text) {
    return String(text ?? "").split("\n").map(l => l.trim()).filter(id => STEPS[id] && STEPS[id].check);
}

const HOLD = 'shift; "$@"; echo; printf "%s" "$0"; read -r _';
// the terminal's own form for a command (lib/launcher.js terminalArgv, audit 4 R1#H2): QML passes it
// as o.termArgv, node requires it
const _L = (typeof require !== "undefined") ? require("./launcher.js") : null;
// argv for a step (null: unknown, or it needs the installer and none was found).
// o: { dot, terminal, closeText, termArgv }
function command(id, o) {
    const s = STEPS[id];
    o = o || {};
    if (!s) return null;
    if (s.gui) return s.gui.slice();
    if (!s.dot || !o.dot) return null;       // (a step with nothing to run: its text says what to do)
    const wrap = o.termArgv || (_L ? _L.terminalArgv : null);
    if (!wrap) return null;
    return wrap(o.terminal || "kitty", ["sh", "-c", HOLD, o.closeText || "", "x", o.dot + "/" + s.dot[0], ...s.dot.slice(1)]);
}

if (typeof module !== "undefined") module.exports = { STEPS, parse, without, command, qtMismatch, qsUnsupported, checkArgv, doneIds };
