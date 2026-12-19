// 6.157.8: data drives mounted at every start, in Settings → Ngày giờ & khởi động → "Ổ đĩa". /etc/fstab read
// as is (0644); a drive added / removed only through the root helper scripts/drives.sh (/usr/lib/hoangducdt/drives,
// pkexec), and only lines of the form hoangducdt-dot's Data drives part writes (UUID=… /mnt|/media/… auto OPTS 0 0)
// — the system's own lines are shown, never touched. services/DataDrives.qml; docs/6.157.8-data-drives.md.

const HELPER = "/usr/lib/hoangducdt/drives";
const OPTS = "nosuid,nodev,nofail,x-gvfs-show,x-systemd.device-timeout=10s";   // = hoangducdt-dot 72-drives.sh
const LIST_ARGV = ["lsblk", "-J", "-o", "PATH,TYPE,UUID,LABEL,FSTYPE,SIZE,MOUNTPOINTS,RM,TRAN"];
const SKIP_FS = ["swap", "crypto_LUKS", "LVM2_member", "linux_raid_member", "BitLocker", "zfs_member", "iso9660", "squashfs"];
const WINDOWS_FS = ["ntfs", "ntfs3", "exfat"];   // (exfat: no owners; ntfs: Fast Startup — warned)
const MOUNT_RE = /^\/(mnt|media)\/[A-Za-z0-9._-]{1,64}$/;
const UUID_RE = /^[A-Fa-f0-9-]{4,64}$/;

// fstab's octal escapes (\040 space…)
const unoct = s => String(s).replace(/\\([0-7]{3})/g, (m, o) => String.fromCharCode(parseInt(o, 8)));
// → [{ spec, uuid, mount, fstype, opts, ours }]
function parseFstab(text) {
    const out = [];
    for (const line of String(text || "").split("\n")) {
        const t = line.trim();
        if (!t || t.charAt(0) === "#") continue;
        const f = t.split(/\s+/);
        if (f.length < 4) continue;
        const u = /^UUID=(.+)$/.exec(f[0]);
        out.push({ spec: f[0], uuid: u ? u[1] : "", mount: unoct(f[1]), fstype: f[2], opts: f[3],
                   ours: !!u && UUID_RE.test(u[1]) && MOUNT_RE.test(unoct(f[1])) && f[2] === "auto" && f[3] === OPTS && f[4] === "0" && f[5] === "0" });
    }
    return out;
}

// lsblk -J → the partitions (or whole-disk filesystems) that could be mounted at start: a filesystem with a UUID,
// not swap / LUKS / RAID…, not in fstab already, not mounted at a system place → [{ path, uuid, label, fstype, size, mount, removable, windows }]
function candidates(json, entries) {
    let j;
    try { j = JSON.parse(json); } catch (e) { return []; }
    const inFstab = {};
    for (const e of entries || []) if (e.uuid) inFstab[e.uuid.toLowerCase()] = true;
    const out = [];
    const walk = (list, disk) => {
        for (const d of list || []) {
            const top = disk || d;
            if (d.uuid && d.fstype && SKIP_FS.indexOf(d.fstype) < 0 && !inFstab[String(d.uuid).toLowerCase()] && (d.type === "part" || d.type === "disk")) {
                const mounts = (d.mountpoints || []).filter(m => m);
                // (mounted elsewhere than a place for removable media / data: a system partition)
                if (!mounts.some(m => !/^\/(run\/media|media|mnt)\//.test(m)))
                    out.push({ path: d.path, uuid: d.uuid, label: String(d.label || "").trim(), fstype: d.fstype, size: d.size || "",
                               mount: mounts[0] || "", removable: top.rm === true || top.tran === "usb", windows: WINDOWS_FS.indexOf(d.fstype) >= 0 });
            }
            if (d.children) walk(d.children, top);
        }
    };
    walk(j && j.blockdevices);
    return out;
}

// /mnt/<label as a safe folder name, else the UUID> — not one taken already (…_2)
function defaultMount(part, entries) {
    let n = String(part.label || "").replace(/[^A-Za-z0-9._-]/g, "_");
    if (!n || n.charAt(0) === ".") n = part.uuid;
    const used = (entries || []).map(e => e.mount);
    let mp = "/mnt/" + n, k = 1;
    while (used.indexOf(mp) >= 0) mp = "/mnt/" + n + "_" + (++k);
    return mp;
}
function mountOk(mp, entries) {
    return MOUNT_RE.test(String(mp)) && !/\/\.{1,2}$/.test(mp) && !(entries || []).some(e => e.mount === mp);
}

function addArgv(uuid, mp, entries) { return UUID_RE.test(String(uuid)) && mountOk(mp, entries) ? ["pkexec", HELPER, "add", uuid, mp] : null; }
function removeArgv(entry) { return entry && entry.ours ? ["pkexec", HELPER, "remove", entry.mount] : null; }

if (typeof module !== "undefined") module.exports = { HELPER, OPTS, LIST_ARGV, MOUNT_RE, parseFstab, candidates, defaultMount, mountOk, addArgv, removeArgv };
