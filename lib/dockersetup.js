const HELPER = "/usr/lib/hoangducdt/docker-dir";
const MARK = ".hoangducdt-docker";
const UNITS = { start: ["docker.service"], stop: ["docker.socket", "docker.service"], restart: ["docker.service"], enable: ["docker.service"], disable: ["docker.service", "docker.socket"] };
function serviceArgv(action) {
    const units = Object.prototype.hasOwnProperty.call(UNITS, action) ? UNITS[action] : null;
    return units ? ["systemctl", action].concat(units) : null;
}

const READ_SH = [
    'command -v docker >/dev/null 2>&1 && echo installed=1',
    'echo "active=$(systemctl is-active docker.service 2>/dev/null)"',
    'echo "enabled=$(systemctl is-enabled docker.service 2>/dev/null)"',
    '[ -x "$1" ] && echo helper=1',
    'd=$(sed -n "s|^What=\\(.*\\)/docker\\$|\\1|p" /etc/systemd/system/var-lib-docker.mount 2>/dev/null); echo "dir=$d"',
    'echo "old=$(head -n1 /var/lib/hoangducdt/docker-old 2>/dev/null)"',
    'echo "work=$(cat /run/hoangducdt/docker-dir 2>/dev/null)"',
    'echo "refused=$(head -n1 /run/hoangducdt/docker-verify 2>/dev/null)"',
    'if [ -e /run/hoangducdt/docker-dir.lock ] && ! flock -n -s /run/hoangducdt/docker-dir.lock true 2>/dev/null; then echo working=1; fi',
    'on=; if mountpoint -q /var/lib/docker && mountpoint -q /var/lib/containerd; then on=1; echo mounted=1; fi',
    '[ -n "$d" ] && [ -z "$on" ] || echo "free=$(df -B1 --output=avail -- "${d:-/var/lib}" 2>/dev/null | tail -n1 | tr -d " ")"',
    ':'].join("\n");
function readArgv() { return ["sh", "-c", READ_SH, "sh", HELPER]; }
function parse(text) {
    const v = {};
    for (const l of String(text || "").split("\n")) { const i = l.indexOf("="); if (i > 0 && !(l.slice(0, i) in v)) v[l.slice(0, i)] = l.slice(i + 1); }
    return { known: "active" in v, gone: !!v.dir && v.mounted !== "1", installed: v.installed === "1", active: v.active === "active", enabled: v.enabled === "enabled", helper: v.helper === "1",
        dir: v.dir || "", old: v.old || "", free: Number(v.free) || 0, work: v.working === "1" ? parseWork(v.work) : null,
        refused: v.refused ? errorText("docker-dir: [" + v.refused.replace(" ", "] ")) : "" };
}
function parseWork(line) {
    const m = /^(\w+)(?: (\d+) (\d+))?$/.exec(String(line || "").trim());
    if (!m) return { step: "check", percent: -1, done: 0, total: 0 };
    const done = Number(m[2]) || 0, total = Number(m[3]) || 0;
    return { step: m[1], done, total, percent: m[1] === "copy" && total > 0 ? Math.min(100, Math.floor(done * 100 / total)) : -1 };
}

function cleanPath(path, home) {
    const p = String(path || "").trim().replace(/^file:\/\//, "").replace(/^~(?=\/|$)/, home || "~");
    return p === "/" ? p : p.replace(/\/+$/, "");
}
const CHECK_SH = 'p=$1; r=$(realpath -m -- "$p") || exit 1; echo "real=$r"; [ -f "$r/$2" ] && [ -d "$r/docker" ] && [ -d "$r/containerd" ] && echo store=1; '
    + 'if [ -d "$r" ]; then [ -n "$(ls -A -- "$r" 2>/dev/null)" ] && echo used=1; mountpoint -q -- "$r" && echo mount=1; if ! [ -r "$r" ]; then echo used=1; fi; fi; '
    + 'q=$r; while [ ! -d "$q" ]; do q=$(dirname -- "$q"); done; echo "fs=$(findmnt -n -o FSTYPE --target "$q" | tail -n1)"; echo "free=$(df -B1 --output=avail -- "$q" | tail -n1 | tr -d " ")"; '
    + 'while :; do o=$(stat -c "%u %a" -- "$q"); case "$o" in "0 "*[2367][0-7]|"0 "*[2367]) case "$o" in "0 1"???) ;; *) echo "weak=$q"; break ;; esac ;; "0 "*) ;; *) echo "weak=$q"; break ;; esac; [ "$q" != / ] || break; q=$(dirname -- "$q"); done; :';
function checkArgv(path) { return ["sh", "-c", CHECK_SH, "sh", path, MARK]; }
const FS_OK = ["ext4", "xfs", "btrfs", "f2fs", "bcachefs"];
function plan(text, cur) {
    const v = {};
    for (const l of String(text || "").split("\n")) { const i = l.indexOf("="); if (i > 0) v[l.slice(0, i)] = l.slice(i + 1); }
    const real = v.real || "", free = Number(v.free) || 0, weak = v.weak || "";
    if (real[0] !== "/") return { error: "folder" };
    if (FS_OK.indexOf(v.fs) < 0) return { error: "fs" };
    if (cur && real === cur) return { error: "same" };
    if (v.store === "1") return { action: "adopt", dir: real, free, weak };
    const whole = v.mount === "1" || v.used === "1" || /^\/(mnt|media)\/[^/]+$/.test(real) || /^\/home\/[^/]+$/.test(real);
    const dir = whole ? (real === "/" ? "" : real) + "/Docker" : real;
    if (cur && dir === cur) return { error: "same" };
    if (!folderOk(dir)) return { error: "folder" };
    return { action: "move", dir, free, weak };
}
function folderOk(d) {
    if (d[0] !== "/" || /[\u0000-\u001f\u007f"\\%]/.test(d) || / $/.test(d)) return false;
    if (/^\/(usr|etc|bin|sbin|lib|lib64|boot|efi|proc|sys|dev|run|var|root|tmp)(\/|$)/.test(d)) return false;
    return !/^\/((home|mnt|media)(\/[^/]*)?)?$/.test(d);
}
function argv(action, dir) {
    if (action === "reset" || action === "clean") return ["pkexec", HELPER, action];
    if ((action === "move" || action === "adopt") && folderOk(String(dir || ""))) return ["pkexec", HELPER, action, dir];
    return null;
}

const ERRORS = {
    folder: "Thư mục này không dùng được: chọn một thư mục con trên ổ dữ liệu, vd /mnt/Data/Docker",
    fs: "Định dạng của ổ này không chứa được dữ liệu Docker (cần ext4, btrfs, xfs, f2fs hoặc bcachefs)",
    same: "Docker đang dùng đúng thư mục này",
    full: "Thư mục đã có tệp khác: chọn thư mục trống hoặc thư mục mới",
    store: "Thư mục này đã có dữ liệu Docker: chọn lại nó để dùng luôn dữ liệu đó",
    owner: "Dữ liệu Docker trong thư mục này không thuộc root nên không dùng được",
    nostore: "Không thấy dữ liệu Docker trong thư mục này",
    space: "Ổ đích không đủ chỗ trống",
    old: "Bản ở chỗ cũ vẫn còn: xoá nó trước khi chuyển lần nữa",
    foreign: "Thư mục dữ liệu Docker đã được đặt bằng cách khác trên máy này: giữ nguyên, không sửa",
    custom: "Thư mục dữ liệu Docker đã được đặt riêng trong cấu hình Docker: bỏ thiết lập đó trước",
    driver: "Docker đang lưu image bằng snapshot của ổ đĩa nên không chép sang chỗ khác được",
    missing: "Ổ chứa dữ liệu Docker chưa được gắn",
    layout: "Thư mục này là liên kết hoặc một subvolume riêng của ổ: chọn một thư mục thường",
    verify: "Docker không được chạy: thư mục dữ liệu không còn là thư mục đã chọn (bị thay, thành liên kết hoặc nằm trên ổ khác). Vừa khôi phục từ bản sao lưu thì chọn lại thư mục đó",
    stop: "Không dừng được Docker",
    busy: "Còn container đang giữ dữ liệu: dừng hết container rồi thử lại",
    copy: "Chép dữ liệu bị lỗi — đã trả lại như cũ",
    mount: "Không gắn được thư mục mới — đã trả lại như cũ",
    start: "Docker không chạy được với thư mục mới — đã trả lại như cũ",
    running: "Đang chuyển dữ liệu Docker rồi"
};
function errorText(stderr) {
    const lines = String(stderr || "").trim().split("\n");
    for (const l of lines.reverse()) {
        const m = /^docker-dir: \[(\w+)\] (.*)$/.exec(l);
        if (m) return ERRORS[m[1]] || m[2];
    }
    return lines[0] || "";
}
function bytes(n) {
    const u = ["B", "KB", "MB", "GB", "TB"];
    let v = Math.max(0, Number(n) || 0), i = 0;
    while (v >= 1000 && i < u.length - 1) { v /= 1000; i++; }
    return (i === 0 || v >= 100 ? String(Math.round(v)) : v.toFixed(1)) + " " + u[i];
}

if (typeof module !== "undefined") module.exports = { HELPER, MARK, serviceArgv, READ_SH, readArgv, parse, parseWork, cleanPath, checkArgv, plan, folderOk, argv, ERRORS, errorText, bytes };
