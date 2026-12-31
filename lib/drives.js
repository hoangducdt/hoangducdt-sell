const LIST_ARGV = ["lsblk", "-J", "-b", "-o", "PATH,NAME,LABEL,SIZE,FSTYPE,MOUNTPOINTS,RM,HOTPLUG,TRAN,TYPE,MODEL,VENDOR,RO"];
const SKIP_FS = ["crypto_LUKS", "swap", "LVM2_member", "linux_raid_member", "BitLocker"];

function isDev(p) {
    return /^\/dev\/[A-Za-z0-9_][A-Za-z0-9._/-]*$/.test(String(p)) && String(p).indexOf("..") < 0;
}

function removable(d) {
    return d.type === "disk" && (d.rm === true || d.tran === "usb" || /^\/dev\/mmcblk\d+$/.test(d.path || ""));
}

function driveName(d) {
    return [d.vendor, d.model].map(x => String(x || "").trim()).filter(x => x).join(" ") || String(d.name || d.path || "");
}

function volume(v, d) {
    const mounts = (v.mountpoints || []).filter(m => m);
    return { path: v.path, disk: d.path, name: String(v.label || "").trim() || driveName(d), fstype: v.fstype,
             size: Number(v.size) || 0, mount: mounts[0] || "", ro: !!v.ro };
}

function parse(json) {
    let j;
    try { j = JSON.parse(json); } catch (e) { return []; }
    const out = [];
    for (const d of (j && j.blockdevices) || []) {
        if (!removable(d) || !isDev(d.path)) continue;
        const vols = d.children && d.children.length ? d.children : [d];
        for (const v of vols)
            if (v.fstype && SKIP_FS.indexOf(v.fstype) < 0 && isDev(v.path)) out.push(volume(v, d));
    }
    return out;
}

function unmounted(list) { return (list || []).filter(v => !v.mount); }

function added(prev, next) {
    const had = {}, seen = {}, out = [];
    for (const v of prev || []) had[v.disk] = true;
    for (const v of next || [])
        if (!had[v.disk] && !seen[v.disk]) { seen[v.disk] = true; out.push(v); }
    return out;
}

function mountArgv(p) {
    return isDev(p) ? ["sh", "-c", 'udisksctl mount -b "$1" --no-user-interaction >/dev/null && exec lsblk -J -o PATH,MOUNTPOINTS "$1"', "sh", p] : null;
}
function unmountArgv(p) { return isDev(p) ? ["udisksctl", "unmount", "-b", p, "--no-user-interaction"] : null; }
function ejectArgv(disk, mounted) {
    if (!isDev(disk) || !(mounted || []).every(isDev)) return null;
    return ["sh", "-c", 'd=$1; shift; for p; do udisksctl unmount -b "$p" --no-user-interaction || exit 1; done; exec udisksctl power-off -b "$d" --no-user-interaction',
            "sh", disk].concat(mounted || []);
}

function mountedAt(out) {
    let j;
    try { j = JSON.parse(out); } catch (e) { return ""; }
    const d = ((j && j.blockdevices) || [])[0];
    return ((d && d.mountpoints) || []).filter(m => m)[0] || "";
}

function errorKind(err) {
    const e = String(err || "");
    if (/DeviceBusy|target is busy/.test(e)) return "busy";
    if (/NotAuthorized/.test(e)) return "auth";
    return "other";
}

function noticeArgv(v, app, title, openLabel) {
    const body = String(v.name || v.path).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;") + (v.fstype ? " (" + v.fstype + ")" : "");
    return ["notify-send", "-a", app, "-i", "drive-removable-media", "-A", "open=" + openLabel, "--", title, body];
}

function isChange(line) {
    const l = String(line || "");
    return /InterfacesAdded|InterfacesRemoved/.test(l) || (/PropertiesChanged/.test(l) && /'MountPoints'/.test(l));
}

if (typeof module !== "undefined")
    module.exports = { LIST_ARGV, parse, unmounted, added, mountArgv, unmountArgv, ejectArgv, mountedAt, errorKind, noticeArgv, isChange, isDev };
