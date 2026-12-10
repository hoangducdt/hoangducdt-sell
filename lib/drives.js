// Removable drives (USB sticks, SD cards, USB disks) through udisks: lsblk lists them, udisksctl
// mounts / unmounts / powers off (as the user, polkit "allow_active": no password on the seat).

const LIST_ARGV = ["lsblk", "-J", "-b", "-o", "PATH,NAME,LABEL,SIZE,FSTYPE,MOUNTPOINTS,RM,HOTPLUG,TRAN,TYPE,MODEL,VENDOR,RO"];
const SKIP_FS = ["crypto_LUKS", "swap", "LVM2_member", "linux_raid_member", "BitLocker"];

function isDev(p) {
    return /^\/dev\/[A-Za-z0-9_][A-Za-z0-9._\/-]*$/.test(String(p)) && String(p).indexOf("..") < 0;
}

function removable(d) {
    // rm, or a USB / SD (mmc) disk; plain "hotplug" alone also marks internal SATA ports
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

// the first volume of each disk that is in `next` but not in `prev`
function added(prev, next) {
    const had = {}, seen = {}, out = [];
    for (const v of prev || []) had[v.disk] = true;
    for (const v of next || [])
        if (!had[v.disk] && !seen[v.disk]) { seen[v.disk] = true; out.push(v); }
    return out;
}

function mountArgv(p) { return isDev(p) ? ["udisksctl", "mount", "-b", p, "--no-user-interaction"] : null; }
function unmountArgv(p) { return isDev(p) ? ["udisksctl", "unmount", "-b", p, "--no-user-interaction"] : null; }
// unmount every mounted volume, then power the disk off (safe to pull)
function ejectArgv(disk, mounted) {
    if (!isDev(disk) || !(mounted || []).every(isDev)) return null;
    return ["sh", "-c", 'd=$1; shift; for p; do udisksctl unmount -b "$p" --no-user-interaction || exit 1; done; exec udisksctl power-off -b "$d" --no-user-interaction',
            "sh", disk].concat(mounted || []);
}

function mountedAt(out) {
    const m = /^Mounted \S+ at (.+?)\.?\s*$/m.exec(String(out || ""));
    return m ? m[1] : "";
}

function errorKind(err) {
    const e = String(err || "");
    if (/DeviceBusy|target is busy/.test(e)) return "busy";
    if (/NotAuthorized/.test(e)) return "auth";
    return "other";
}

// notify-send argv for "a drive was plugged in" (blocks until answered; prints "open" if chosen)
function noticeArgv(v, app, title, openLabel) {
    const body = String(v.name || v.path).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;") + (v.fstype ? " (" + v.fstype + ")" : "");
    return ["notify-send", "-a", app, "-i", "drive-removable-media", "-A", "open=" + openLabel, title, body];
}

// a `gdbus monitor` line from udisks that means devices or mount points changed
function isChange(line) {
    const l = String(line || "");
    return /InterfacesAdded|InterfacesRemoved/.test(l) || (/PropertiesChanged/.test(l) && /'MountPoints'/.test(l));
}

if (typeof module !== "undefined")
    module.exports = { LIST_ARGV, parse, added, mountArgv, unmountArgv, ejectArgv, mountedAt, errorKind, noticeArgv, isChange, isDev };
