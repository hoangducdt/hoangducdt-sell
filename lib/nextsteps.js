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
        dot: ["scripts/onedrive.sh", "--mount-only"] }
};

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

if (typeof module !== "undefined") module.exports = { STEPS, parse, without, command };
