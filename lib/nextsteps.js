// What the installer couldn't do by itself (it runs without a browser or keyboard: a Microsoft
// sign-in, the rclone drive) — 4.16.1, audit 3 R4#2/R3#4. The installer writes one id per line to
// ${XDG_STATE_HOME:-~/.local/state}/hoangducdt-dot/next-steps (hoangducdt-dot lib/common.sh
// next_step); the shell shows them (Settings → About) with its own words and builds the command.
// The file holds ids only: an unknown id (a newer installer) is skipped, never run.

const STEPS = {
    "onedrive-login": { icon: "cloud", title: "Đăng nhập OneDrive",
        desc: "Mở OneDriveGUI rồi bấm Login để đăng nhập Microsoft — đồng bộ thư mục bắt đầu sau đó.", gui: ["onedrivegui"] },
    "onedrive-mount": { icon: "cloud_sync", title: "Gắn ổ OneDrive",
        desc: "Kết nối rclone với OneDrive (mở trình duyệt để cho phép) và gắn toàn bộ OneDrive như một ổ đĩa. Mở trong terminal.",
        dot: ["scripts/onedrive.sh", "--mount-only"] },
    // also found by the shell itself (qtMismatch): a repo quickshell built on another Qt than the one
    // installed may crash (audit 3 R3#7); gone again once they match
    "quickshell-rebuild": { icon: "build", title: "Build lại Quickshell",
        desc: "Quickshell được build trên bản Qt khác bản đang cài nên shell có thể bị crash. Chờ kho build lại (cập nhật hệ thống), hoặc build lại ngay — mở trong terminal, cần mật khẩu.",
        dot: ["scripts/rebuild-quickshell.sh"] }
};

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

const HOLD = 'shift; "$@"; echo; printf "%s" "$0"; read -r _';
// argv for a step (null: unknown, or it needs the installer and none was found).
// o: { dot, terminal, closeText }
function command(id, o) {
    const s = STEPS[id];
    o = o || {};
    if (!s) return null;
    if (s.gui) return s.gui.slice();
    if (!o.dot) return null;
    return [o.terminal || "kitty", "sh", "-c", HOLD, o.closeText || "", "x", o.dot + "/" + s.dot[0], ...s.dot.slice(1)];
}

if (typeof module !== "undefined") module.exports = { STEPS, parse, without, command, qtMismatch };
