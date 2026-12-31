const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("../lib/drives.js");

const dev = (o) => Object.assign({ path: "", name: "", label: null, size: 0, fstype: null, mountpoints: [null], rm: false, hotplug: false,
                                   tran: null, type: "part", model: null, vendor: null, ro: false }, o);
const lsblk = JSON.stringify({ blockdevices: [
    dev({ path: "/dev/nvme0n1", type: "disk", tran: "nvme", model: "Fixed SSD", children: [dev({ path: "/dev/nvme0n1p1", fstype: "btrfs", mountpoints: ["/"] })] }),
    dev({ path: "/dev/sdc", type: "disk", rm: true, hotplug: true, tran: "usb", vendor: "Kingston", model: "DataTraveler 3.0", size: 32e9, children: [
        dev({ path: "/dev/sdc1", label: "PHOTOS", fstype: "vfat", size: 16e9, mountpoints: ["/run/media/u/PHOTOS"] }),
        dev({ path: "/dev/sdc2", fstype: "ext4", size: 15e9 }),
        dev({ path: "/dev/sdc3", fstype: "crypto_LUKS", size: 5e8 }),
        dev({ path: "/dev/sdc4", fstype: "swap", size: 5e8 }),
        dev({ path: "/dev/sdc5", fstype: null, size: 1e6 }) ] }),
    dev({ path: "/dev/sdd", type: "disk", hotplug: true, tran: "usb", model: "Portable HDD", fstype: "exfat", label: "BACKUP", size: 1e12 }),
    dev({ path: "/dev/sr0", type: "rom", rm: true, tran: "sata", model: "DVD", fstype: null }),
    dev({ path: "/dev/mmcblk0", type: "disk", rm: false, hotplug: true, tran: null, children: [dev({ path: "/dev/mmcblk0p1", fstype: "vfat", label: "SD" })] }) ] });

test("drives: only removable / hotplug disks; their mountable filesystems (no LUKS, swap, empty)", () => {
    const v = D.parse(lsblk);
    assert.deepEqual(v.map(x => x.path), ["/dev/sdc1", "/dev/sdc2", "/dev/sdd", "/dev/mmcblk0p1"]);
    assert.equal(v[0].disk, "/dev/sdc");
    assert.equal(v[0].name, "PHOTOS");
    assert.equal(v[0].mount, "/run/media/u/PHOTOS");
    assert.equal(v[1].mount, "");
    assert.equal(v[1].name, "Kingston DataTraveler 3.0");
    assert.equal(v[2].disk, "/dev/sdd");
    assert.equal(v[2].name, "BACKUP");
    assert.equal(v[3].name, "SD");
    assert.deepEqual(D.parse(""), []);
    assert.deepEqual(D.parse("{}"), []);
    assert.deepEqual(D.parse("not json"), []);
});

test("drives: new disks between two listings (for the 'plugged in' notice)", () => {
    const a = [{ path: "/dev/sdc1", disk: "/dev/sdc" }];
    const b = [{ path: "/dev/sdc1", disk: "/dev/sdc" }, { path: "/dev/sdd1", disk: "/dev/sdd" }, { path: "/dev/sdd2", disk: "/dev/sdd" }];
    assert.deepEqual(D.added(a, b).map(x => x.path), ["/dev/sdd1"]);
    assert.deepEqual(D.added(b, a), []);
});

test("drives: udisksctl argv (device an argument, never a shell string; bad paths refused)", () => {
    const m = D.mountArgv("/dev/sdc1");
    assert.deepEqual([m[0], m.slice(3)], ["sh", ["sh", "/dev/sdc1"]]);
    assert.ok(!/\/dev\/sd/.test(m[2]));
    assert.deepEqual(D.unmountArgv("/dev/sdc1"), ["udisksctl", "unmount", "-b", "/dev/sdc1", "--no-user-interaction"]);
    const e = D.ejectArgv("/dev/sdc", ["/dev/sdc1", "/dev/sdc2"]);
    assert.equal(e[0], "sh");
    assert.deepEqual(e.slice(3), ["sh", "/dev/sdc", "/dev/sdc1", "/dev/sdc2"]);
    assert.ok(!/\/dev\/sd/.test(e[2]));
    assert.equal(D.mountArgv("/dev/sdc1; rm -rf ~"), null);
    assert.equal(D.mountArgv("-o"), null);
    assert.equal(D.ejectArgv("/etc/passwd", []), null);
});

test("drives: the place a drive was mounted, dots and spaces in its name kept; errors → a short reason", () => {
    for (const at of ["/run/media/u/MY USB", "/run/media/u/Backup.", "/run/media/u/Ổ của tôi"])
        assert.equal(D.mountedAt(JSON.stringify({ blockdevices: [{ path: "/dev/sdc1", mountpoints: [null, at] }] })), at);
    assert.equal(D.mountedAt('{"blockdevices":[{"path":"/dev/sdc1","mountpoints":[null]}]}'), "");
    assert.equal(D.mountedAt(""), "");
    assert.equal(D.errorKind("Error unmounting /dev/sdc1: GDBus.Error:org.freedesktop.UDisks2.Error.DeviceBusy: Error unmounting: target is busy"), "busy");
    assert.equal(D.errorKind("GDBus.Error:org.freedesktop.UDisks2.Error.NotAuthorizedCanObtain: Not authorized"), "auth");
    assert.equal(D.errorKind("Error mounting: wrong fs type"), "other");
});

test("drives: udisks D-Bus lines that mean 'devices or mounts changed'", () => {
    assert.ok(D.isChange("/org/freedesktop/UDisks2: org.freedesktop.DBus.ObjectManager.InterfacesAdded (objectpath '/org/freedesktop/UDisks2/block_devices/sdc1', {...})"));
    assert.ok(D.isChange("/org/freedesktop/UDisks2: org.freedesktop.DBus.ObjectManager.InterfacesRemoved (objectpath '/x', ['a'])"));
    assert.ok(D.isChange("/org/freedesktop/UDisks2/block_devices/sdc1: org.freedesktop.DBus.Properties.PropertiesChanged ('org.freedesktop.UDisks2.Filesystem', {'MountPoints': <[b'/run/media/u/X']>}, @as [])"));
    assert.ok(!D.isChange("/org/freedesktop/UDisks2/drives/X: org.freedesktop.DBus.Properties.PropertiesChanged ('org.freedesktop.UDisks2.Drive.Ata', {'SmartUpdated': <uint64 1>}, @as [])"));
});

test("drives: the 'plugged in' notice — name in the text, one 'open' action, no shell", () => {
    const a = D.noticeArgv({ path: "/dev/sdc1", disk: "/dev/sdc", name: "PHOTOS", size: 16e9, fstype: "vfat" }, "Sell", "Đã cắm ổ", "Mở");
    assert.equal(a[0], "notify-send");
    assert.ok(a.includes("open=Mở"));
    assert.ok(a.includes("Đã cắm ổ"));
    assert.ok(a.some(x => /PHOTOS/.test(x)));
    assert.equal(a[a.indexOf("-a") + 1], "Sell");
});

test("drives: notify setting defaults to on", () => {
    assert.equal(require("../lib/defaults.js").DEFAULTS.drives.notify, true);
});

test("drives: a plugged-in drive nobody mounted is offered in the file manager", () => {
    const v = D.parse(JSON.stringify({ blockdevices: [{ path: "/dev/sdc", type: "disk", rm: true, tran: "usb", children: [
        { path: "/dev/sdc1", label: "Ventoy", fstype: "exfat", mountpoints: [null] }, { path: "/dev/sdc2", label: "X", fstype: "vfat", mountpoints: ["/run/media/u/X"] }] }] }));
    assert.deepEqual(D.unmounted(v).map(x => [x.path, x.name]), [["/dev/sdc1", "Ventoy"]]);
    assert.deepEqual(D.unmounted(null), []);
});
