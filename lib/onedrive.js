// 6.157.3: OneDrive in Settings (Settings → Ngày giờ & khởi động → "OneDrive", shown only when the `onedrive`
// client is installed — hoangducdt-dot, OneDrive): the sign-in, the synced folder and what is kept, the
// sync running, and the whole drive mounted through rclone (its user unit). Changing what is synced stays
// in OneDriveGUI (a change there needs the client's resync). services/OneDrive.qml.

const MOUNT_UNIT = "rclone-onedrive.service";   // written and enabled by hoangducdt-dot scripts/onedrive.sh

// the reader's output: sections split by "@@NAME" lines → { NAME: text }
function sections(text) {
    const out = {};
    let key = "", buf = [];
    for (const line of String(text || "").split("\n")) {
        const m = /^@@([A-Z]+)$/.exec(line);
        if (m) { if (key) out[key] = buf.join("\n"); key = m[1]; buf = []; }
        else buf.push(line);
    }
    if (key) out[key] = buf.join("\n");
    return out;
}
// ~/.config/onedrive/config: key = "value" lines (# comments) → { key: value }
function parseConfig(text) {
    const out = {};
    for (const line of String(text || "").split("\n")) {
        const m = /^\s*([a-z_]+)\s*=\s*"?(.*?)"?\s*$/.exec(line);
        if (m && line.trim().charAt(0) !== "#") out[m[1]] = m[2];
    }
    return out;
}
// the folder synced (the client's default when unset), ~ expanded
function syncDir(cfg, home) {
    const d = cfg.sync_dir || "~/OneDrive";
    return d.charAt(0) === "~" ? String(home || "").replace(/\/$/, "") + d.slice(1) : d;
}
// sync_list: the folders kept on this computer (none = everything)
function syncList(text) {
    return String(text || "").split("\n").map(l => l.trim()).filter(l => l && l.charAt(0) !== "#");
}
// seconds → "5 phút" style: { n, unit: "s" | "min" | "h" }
function interval(cfg) {
    const s = parseInt(cfg.monitor_interval || "300", 10) || 300;
    return s % 3600 === 0 ? { n: s / 3600, unit: "h" } : s % 60 === 0 ? { n: s / 60, unit: "min" } : { n: s, unit: "s" };
}
// the rclone drive: start | stop | enable | disable of its user unit
function mountArgv(action) {
    return ["start", "stop", "enable", "disable"].indexOf(action) >= 0 ? ["systemctl", "--user", action, MOUNT_UNIT] : null;
}
// `findmnt -rn -t fuse.rclone -o SOURCE,TARGET` → the OneDrive remote's mount point ("" none)
function mountPoint(text) {
    for (const line of String(text || "").split("\n")) {
        const [src, target] = line.trim().split(/\s+/);
        if (src && target && /^onedrive[^:]*:/i.test(src)) return target.replace(/\\x20/g, " ");
    }
    return "";
}

if (typeof module !== "undefined") module.exports = { MOUNT_UNIT, sections, parseConfig, syncDir, syncList, interval, mountArgv, mountPoint };
