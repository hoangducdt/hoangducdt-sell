const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const T = require("../lib/fstab.js");

const FSTAB = `# /etc/fstab
UUID=0A1B-2C3D /boot vfat defaults,umask=0077 0 2
UUID=00000000-0000-4000-8000-000000000001 / btrfs subvol=/@,defaults 0 0
UUID=00000000-0000-4000-8000-000000000001 /home btrfs subvol=/@home,defaults 0 0
tmpfs /tmp tmpfs defaults,noatime,mode=1777 0 0
UUID=00000000-0000-4000-8000-0000000000f0 /mnt/F auto ${T.OPTS} 0 0
UUID=1111-2222 /mnt/My\\040Disk ntfs3 defaults 0 0
`;

test("parseFstab: every line, octal unescaped; ours = the installer's exact form only", () => {
    const e = T.parseFstab(FSTAB);
    assert.strictEqual(e.length, 6);
    assert.deepStrictEqual(e.filter(x => x.ours).map(x => x.mount), ["/mnt/F"]);
    assert.strictEqual(e[5].mount, "/mnt/My Disk");
    assert.ok(!e[0].ours && !e[1].ours);
});

test("candidates: data partitions not in fstab, not system-mounted, LUKS / swap left out; Windows / removable marked", () => {
    const j = JSON.stringify({ blockdevices: [
        { path: "/dev/sda", type: "disk", children: [{ path: "/dev/sda1", type: "part", uuid: "00000000-0000-4000-8000-0000000000f0", label: "F", fstype: "btrfs", mountpoints: ["/mnt/F"] }] },
        { path: "/dev/nvme0n1", type: "disk", children: [
            { path: "/dev/nvme0n1p1", type: "part", uuid: "0A1B-2C3D", fstype: "vfat", mountpoints: ["/boot"] },
            { path: "/dev/nvme0n1p2", type: "part", uuid: "aaaa-bbbb", fstype: "btrfs", mountpoints: ["/", "/home"] },
            { path: "/dev/nvme0n1p3", type: "part", uuid: "cccc-dddd", label: "Data Disk", fstype: "ext4", size: "1T", mountpoints: [null] },
            { path: "/dev/nvme0n1p4", type: "part", uuid: "eeee", fstype: "crypto_LUKS", mountpoints: [] },
            { path: "/dev/nvme0n1p5", type: "part", uuid: "ABCD-1234", label: "Win", fstype: "ntfs", mountpoints: [] }] },
        { path: "/dev/sdc", type: "disk", tran: "usb", rm: true, children: [{ path: "/dev/sdc1", type: "part", uuid: "9999-0000", label: "USB", fstype: "exfat", mountpoints: ["/run/media/u/USB"] }] },
        { path: "/dev/zram0", type: "disk", uuid: "z", fstype: "swap", mountpoints: ["[SWAP]"] }] });
    const c = T.candidates(j, T.parseFstab(FSTAB));
    assert.deepStrictEqual(c.map(p => p.path), ["/dev/nvme0n1p3", "/dev/nvme0n1p5", "/dev/sdc1"]);
    assert.ok(c[1].windows && !c[0].windows);
    assert.ok(c[2].removable && c[2].mount === "/run/media/u/USB");
    assert.deepStrictEqual(T.candidates("junk", []), []);
});

test("defaultMount / mountOk / argv", () => {
    const e = T.parseFstab(FSTAB);
    assert.strictEqual(T.defaultMount({ label: "Data Disk", uuid: "cccc" }, e), "/mnt/Data_Disk");
    assert.strictEqual(T.defaultMount({ label: "F", uuid: "x" }, e), "/mnt/F_2");
    assert.strictEqual(T.defaultMount({ label: "..", uuid: "cccc-dddd" }, e), "/mnt/cccc-dddd");
    assert.ok(T.mountOk("/media/Data", e));
    for (const bad of ["/mnt/F", "/mnt/..", "/mnt/.", "/home/x", "/mnt/a/b", "/mnt/a b", "/mnt/", "/mnt/x\n"]) assert.ok(!T.mountOk(bad, e), bad);
    assert.deepStrictEqual(T.addArgv("cccc-dddd", "/mnt/Data", e), ["pkexec", T.HELPER, "add", "cccc-dddd", "/mnt/Data"]);
    assert.strictEqual(T.addArgv("cc;dd", "/mnt/Data", e), null);
    assert.deepStrictEqual(T.removeArgv(e[4]), ["pkexec", T.HELPER, "remove", "/mnt/F"]);
    assert.strictEqual(T.removeArgv(e[1]), null);
});

function sandbox() {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-drives-")), fstab = path.join(d, "fstab"), by = path.join(d, "by-uuid"), log = path.join(d, "sys.log");
    fs.writeFileSync(fstab, FSTAB);
    fs.mkdirSync(by);
    fs.writeFileSync(path.join(by, "cccc-dddd"), "");
    const stub = path.join(d, "sys");
    fs.writeFileSync(stub, `#!/bin/sh\necho "$*" >> "${log}"\ncase "$*" in "mountpoint -q -- /mnt/F") exit 0;; mountpoint*) exit 1;; "umount -- /mnt/Busy") exit 32;; esac\nexit 0\n`, { mode: 0o755 });
    const run = (...a) => spawnSync("bash", [path.join(__dirname, "../scripts/drives.sh"), ...a], { encoding: "utf8", env: { ...process.env, DRIVES_FSTAB: fstab, DRIVES_BYUUID: by, DRIVES_RUN: stub, PKEXEC_UID: "1000" } });
    return { d, fstab, log, run, calls: () => fs.existsSync(log) ? fs.readFileSync(log, "utf8") : "" };
}

test("drives.sh add: the installer's line appended, backed up, folder made + mounted; bad / taken refused, nothing changed", () => {
    const s = sandbox();
    try {
        const r = s.run("add", "cccc-dddd", "/mnt/Data");
        assert.strictEqual(r.status, 0, r.stderr);
        const t = fs.readFileSync(s.fstab, "utf8");
        assert.ok(t.endsWith(`UUID=cccc-dddd /mnt/Data auto ${T.OPTS} 0 0\n`));
        assert.strictEqual(fs.readFileSync(s.fstab + ".hoangducdt-backup", "utf8"), FSTAB);
        assert.match(s.calls(), /systemctl daemon-reload\nmkdir -p -- \/mnt\/Data\nmount -- \/mnt\/Data\n/);
        assert.deepStrictEqual(T.parseFstab(t).filter(e => e.ours).map(e => e.mount), ["/mnt/F", "/mnt/Data"]);
        for (const bad of [["add", "cccc-dddd", "/mnt/Other"], ["add", "ffff", "/mnt/X"], ["add", "cccc-dddd", "/home/x"], ["add", "cc;dd", "/mnt/X"],
                           ["add", "00000000-0000-4000-8000-0000000000f0", "/mnt/Y"], ["add", "cccc-dddd", "/mnt/.."], ["add", "cccc-dddd"], ["nope"]])
            assert.notStrictEqual(s.run(...bad).status, 0, JSON.stringify(bad));
        assert.strictEqual(fs.readFileSync(s.fstab, "utf8"), t, "refused: nothing changed");
    } finally { fs.rmSync(s.d, { recursive: true, force: true }); }
});

test("drives.sh add: a mount point already mounted or not empty refused, nothing changed", () => {
    const s = sandbox();
    try {
        const stub = path.join(s.d, "sys");
        fs.writeFileSync(stub, fs.readFileSync(stub, "utf8").replace('case "$*" in', 'case "$*" in "mountpoint -q -- /mnt/Used") exit 0;; "find /mnt/Full -mindepth 1 -maxdepth 1 -print -quit") echo /mnt/Full/x; exit 0;;'));
        for (const mp of ["/mnt/Used", "/mnt/Full"]) {
            const r = s.run("add", "cccc-dddd", mp);
            assert.notStrictEqual(r.status, 0, mp);
            assert.strictEqual(fs.readFileSync(s.fstab, "utf8"), FSTAB, mp + ": nothing changed");
        }
        assert.strictEqual(s.run("add", "cccc-dddd", "/mnt/Empty").status, 0);
    } finally { fs.rmSync(s.d, { recursive: true, force: true }); }
});

test("drives.sh remove: only our line, unmounted first; a system line or a busy drive refused", () => {
    const s = sandbox();
    try {
        let r = s.run("remove", "/mnt/F");
        assert.strictEqual(r.status, 0, r.stderr);
        assert.ok(!fs.readFileSync(s.fstab, "utf8").includes("/mnt/F "));
        assert.match(s.calls(), /umount -- \/mnt\/F\n/);
        assert.strictEqual(fs.readFileSync(s.fstab, "utf8").split("\n").length, FSTAB.split("\n").length - 1);
        for (const bad of [["remove", "/home"], ["remove", "/boot"], ["remove", "/mnt/My Disk"], ["remove", "/mnt/F"], ["remove"]])
            assert.notStrictEqual(s.run(...bad).status, 0, JSON.stringify(bad));
        fs.appendFileSync(s.fstab, `UUID=cccc-dddd /mnt/Busy auto ${T.OPTS} 0 0\n`);
        fs.writeFileSync(s.d + "/sys2", "");
        const stub = fs.readFileSync(path.join(s.d, "sys"), "utf8").replace('"mountpoint -q -- /mnt/F") exit 0;;', '"mountpoint -q -- /mnt/F"|"mountpoint -q -- /mnt/Busy") exit 0;;');
        fs.writeFileSync(path.join(s.d, "sys"), stub);
        const before = fs.readFileSync(s.fstab, "utf8");
        r = s.run("remove", "/mnt/Busy");
        assert.notStrictEqual(r.status, 0);
        assert.match(r.stderr, /in use/);
        assert.strictEqual(fs.readFileSync(s.fstab, "utf8"), before);
    } finally { fs.rmSync(s.d, { recursive: true, force: true }); }
});

test("drives: installed as a root helper with its own polkit action, removed on uninstall", () => {
    const inst = fs.readFileSync(path.join(__dirname, "../scripts/install.sh"), "utf8");
    assert.match(inst, /"scripts\/drives\.sh:\$SYSROOT\/usr\/lib\/hoangducdt\/drives:755"/);
    assert.match(inst, /"\$sys\/usr\/lib\/hoangducdt\/drives"/);
    assert.match(fs.readFileSync(path.join(__dirname, "../packages/polkit/org.hoangducdt.sell.policy"), "utf8"), /exec\.path">\/usr\/lib\/hoangducdt\/drives</);
});

test("drives.sh add: an empty new drive is given to the user with a spec the real chown takes, and a failure is said (B16)", () => {
    const s = sandbox();
    try {
        const mine = path.join(s.d, "mine");
        fs.writeFileSync(mine, "");
        const stub = path.join(s.d, "sys");
        fs.writeFileSync(stub, fs.readFileSync(stub, "utf8").replace('case "$*" in', `case "$1" in chown) shift; chown "$1" -- "${mine}" || exit $?; exit 0;; esac\ncase "$*" in`));
        const uid = String(process.getuid());
        const go = () => spawnSync("bash", [path.join(__dirname, "../scripts/drives.sh"), "add", "cccc-dddd", "/mnt/NoSuchDiskHere"], { encoding: "utf8",
            env: { ...process.env, DRIVES_FSTAB: s.fstab, DRIVES_BYUUID: path.join(s.d, "by-uuid"), DRIVES_RUN: stub, PKEXEC_UID: uid } });
        let r = go();
        assert.strictEqual(r.status, 0, r.stderr);
        if (Number(uid) >= 1000) {
            assert.match(s.calls(), new RegExp("chown " + uid + ":" + process.getgid() + " -- /mnt/NoSuchDiskHere"));
            assert.strictEqual(r.stderr, "", "the real chown took the spec");
        }
        fs.writeFileSync(s.fstab, FSTAB);
        fs.writeFileSync(stub, fs.readFileSync(stub, "utf8").replace(/chown\) shift;.*?exit 0;;/, "chown) exit 1;;"));
        r = go();
        if (Number(uid) >= 1000) assert.match(r.stderr, /drives: .*could not be given to you/, "a failed chown is not swallowed: " + r.status + " " + r.stderr);
    } finally { fs.rmSync(s.d, { recursive: true, force: true }); }
});
