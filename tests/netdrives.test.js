const test = require("node:test");
const assert = require("node:assert/strict");
const N = require("../lib/netdrives.js");

// 6.78: network / cloud drives — GVFS (smb, sftp, ftp, WebDAV) through gio, rclone remotes through rclone mount
test("kindOf: gvfs schemes, rclone remotes, the rest refused", () => {
    for (const u of ["smb://nas/share", "sftp://me@host/home/me", "davs://cloud.ex/remote.php/dav", "dav://h/x", "ftp://h/", "afp://mac/x", "nfs://h/x"])
        assert.equal(N.kindOf(u), "gvfs", u);
    assert.equal(N.kindOf("rclone:onedrive:"), "rclone");
    assert.equal(N.kindOf("rclone:gdrive:Photos/2026"), "rclone");
    for (const u of ["", "http://x", "file:///etc", "smb://", "rclone:", "rclone:-x:", "smb://h/a\nb", "-o x"]) assert.equal(N.kindOf(u), null, JSON.stringify(u));
});

test("clean: name + url pairs, bad ones and repeats dropped, a name from the url when missing", () => {
    assert.deepEqual(N.clean([{ name: " NAS ", url: "smb://nas/share/" }, { url: "rclone:onedrive:" }, { name: "x", url: "http://x" }, { name: "y", url: "smb://nas/share" }, null]),
        [{ name: "NAS", url: "smb://nas/share" }, { name: "onedrive", url: "rclone:onedrive:" }]);
    assert.equal(N.clean([{ url: "sftp://me@host/srv/data" }])[0].name, "data");
    assert.equal(N.clean([{ url: "smb://nas/" }])[0].name, "nas");
});

test("mountDir: rclone mounts under ~/Cloud/<safe name>", () => {
    assert.equal(N.mountDir("/home/u", { name: "One Drive/../x", url: "rclone:onedrive:" }), "/home/u/Cloud/One Drive_.._x");
    assert.equal(N.mountDir("/home/u", { name: "..", url: "rclone:a:" }), "/home/u/Cloud/a");
});

test("mountArgv / unmountArgv", () => {
    const g = { name: "NAS", url: "smb://nas/share" }, r = { name: "od", url: "rclone:onedrive:" };
    assert.deepEqual(N.mountArgv("/h", g), ["gio", "mount", "--", "smb://nas/share"]);
    assert.deepEqual(N.unmountArgv("/h", g), ["gio", "mount", "-u", "--", "smb://nas/share"]);
    const m = N.mountArgv("/h", r);
    assert.equal(m[0], "sh");
    assert.deepEqual(m.slice(-2), ["/h/Cloud/od", "onedrive:"]);
    assert.match(m[2], /rclone mount "\$2" "\$1" --daemon/);
    assert.deepEqual(N.unmountArgv("/h", r).slice(-1), ["/h/Cloud/od"]);
    assert.equal(N.mountArgv("/h", { url: "http://x" }), null);
});

test("mounted: gio mount -l and /proc/mounts", () => {
    const gio = "Drive(0): SSD\n  Type: GProxyDrive\nMount(0): share on nas -> smb://nas/share/\n  Type: GDaemonMount\nMount(1): me on host -> sftp://me@host/\n";
    const proc = "/dev/nvme0n1p2 / btrfs rw 0 0\nonedrive: /h/Cloud/od fuse.rclone rw,nosuid 0 0\nx /h/Cloud/other\\040dir fuse.rclone rw 0 0\n";
    const list = [{ name: "NAS", url: "smb://nas/share" }, { name: "od", url: "rclone:onedrive:" }, { name: "other dir", url: "rclone:b:" }, { name: "h", url: "sftp://me@host/home" }];
    // (an sftp mount is the whole host: a path under it counts; smb://nas/share2 is not under …/share)
    assert.deepEqual(N.mounted(list.concat([{ name: "s2", url: "smb://nas/share2" }]), gio, proc, "/h"),
        { "smb://nas/share": true, "rclone:onedrive:": true, "rclone:b:": true, "sftp://me@host/home": true });
});

test("openTarget: the folder for rclone, the uri for gvfs", () => {
    assert.equal(N.openTarget("/h", { name: "od", url: "rclone:onedrive:" }), "/h/Cloud/od");
    assert.equal(N.openTarget("/h", { name: "n", url: "smb://nas/share" }), "smb://nas/share");
});
