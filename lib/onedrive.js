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

// ── 6.157.3.1: the client's settings, edited here (what OneDriveGUI's settings tab holds) ──
// key, kind, the client's default; resync: a change the client accepts only with --resync (it refuses to
// run until then — the page offers "Đồng bộ lại từ đầu")
const OPTIONS = [
    { key: "sync_dir", kind: "dir", def: "~/OneDrive", resync: true },
    { key: "monitor_interval", kind: "int", def: "300", min: 300, max: 86400 },
    { key: "skip_file", kind: "text", def: "~*|.~*|*.tmp|*.swp|*.partial", resync: true },
    { key: "skip_dir", kind: "text", def: "", resync: true },
    { key: "skip_dotfiles", kind: "bool", def: "false", resync: true },
    { key: "skip_symlinks", kind: "bool", def: "false", resync: true },
    { key: "check_nosync", kind: "bool", def: "false", resync: true },
    { key: "no_remote_delete", kind: "bool", def: "false" },
    { key: "local_first", kind: "bool", def: "false" },
    { key: "rate_limit", kind: "int", def: "0", min: 0, max: 1e10 },
    { key: "classify_as_big_delete", kind: "int", def: "1000", min: 1, max: 1e7 },
    { key: "threads", kind: "int", def: "8", min: 1, max: 16 },
    { key: "disable_notifications", kind: "bool", def: "false" },
    { key: "upload_only", kind: "bool", def: "false" },
    { key: "download_only", kind: "bool", def: "false" }
];
function option(key) { return OPTIONS.find(o => o.key === key) || null; }
// a value the client takes for that option (as text)
function validValue(key, v) {
    const o = option(key), t = String(v ?? "");
    if (!o || /["\\\n\r]/.test(t)) return false;
    if (o.kind === "bool") return t === "true" || t === "false";
    if (o.kind === "int") return /^\d+$/.test(t) && Number(t) >= o.min && Number(t) <= o.max;
    if (o.kind === "dir") return t === "" || /^(~|\/)/.test(t);
    return true;
}
// the option's value in the config (its default when not set)
function valueOf(cfg, key) { const o = option(key); return cfg[key] !== undefined ? cfg[key] : (o ? o.def : ""); }
// the config text with one option set: its line replaced in place, the default (or "") removes it,
// a new one appended; comments and other lines kept. null when the value is not valid.
function setOption(text, key, value) {
    const o = option(key), v = String(value ?? "");
    if (!o || (v !== "" && !validValue(key, v))) return null;
    const re = new RegExp("^\\s*" + key + "\\s*=");
    const lines = String(text || "").split("\n");
    if (lines.length && lines[lines.length - 1] === "") lines.pop();
    const drop = v === "" || v === o.def;
    const line = key + " = \"" + v + "\"";
    let done = false;
    const out = [];
    for (const l of lines) {
        if (re.test(l)) { if (!done && !drop) out.push(line); done = true; continue; }
        out.push(l);
    }
    if (!done && !drop) out.push(line);
    return out.join("\n") + "\n";
}
// sync mode ↔ the two keys: both ways | upload only | download only
function modeOf(cfg) { return valueOf(cfg, "upload_only") === "true" ? "upload" : valueOf(cfg, "download_only") === "true" ? "download" : "both"; }
function setMode(text, mode) {
    const t = setOption(text, "upload_only", mode === "upload" ? "true" : "");
    return t === null ? null : setOption(t, "download_only", mode === "download" ? "true" : "");
}
// sync_list from the edited list (one rule a line)
function listText(rules) {
    const l = (rules || []).map(r => String(r).trim()).filter(r => r);
    return l.some(r => /[\u0000-\u001f]/.test(r)) ? null : (l.length ? l.join("\n") + "\n" : "");
}
// the full resync, in a terminal (the running sync stopped first: the client refuses two at once);
// then OneDriveGUI again when it is there
const RESYNC_CMD = "pkill -x onedrive; sleep 1; onedrive --sync --resync --resync-auth --verbose; command -v onedrivegui >/dev/null && (setsid -f onedrivegui >/dev/null 2>&1)";

if (typeof module !== "undefined") module.exports = { MOUNT_UNIT, sections, parseConfig, syncDir, syncList, interval, mountArgv, mountPoint, OPTIONS, option, validValue, valueOf, setOption, modeOf, setMode, listText, RESYNC_CMD };
