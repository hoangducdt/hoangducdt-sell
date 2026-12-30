const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const D = require("../lib/dockersetup.js");

const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

test("service: only the known actions; stopping stops the socket too, else the next docker call starts it again", () => {
    assert.deepEqual(D.serviceArgv("start"), ["systemctl", "start", "docker.service"]);
    assert.deepEqual(D.serviceArgv("stop"), ["systemctl", "stop", "docker.socket", "docker.service"]);
    for (const bad of ["mask", "constructor", "", undefined]) assert.equal(D.serviceArgv(bad), null);
});

test("parse: state of the service, the folder, the old copy; work only while the helper holds its lock", () => {
    const s = D.parse("installed=1\nactive=active\nenabled=enabled\nhelper=1\ndir=/mnt/Data/Docker = a\nold=/var/lib\nwork=copy 50 200\nworking=1\nfree=1000\nmounted=1\n");
    assert.deepEqual(s, { known: true, gone: false, installed: true, active: true, enabled: true, helper: true, dir: "/mnt/Data/Docker = a", old: "/var/lib", free: 1000, work: { step: "copy", done: 50, total: 200, percent: 25 }, refused: "" });
    assert.equal(D.parse("work=copy 50 200\n").work, null, "left by a run that ended");
    assert.deepEqual(D.parse(""), { known: false, gone: false, installed: false, active: false, enabled: false, helper: false, dir: "", old: "", free: 0, work: null, refused: "" });
    assert.equal(D.parseWork("switch").percent, -1);
});

test("parse: a data folder that is set but not mounted is said, not shown as in use (R4#5)", () => {
    assert.equal(D.parse("active=inactive\ndir=/mnt/Data/Docker\n").gone, true);
    assert.equal(D.parse("active=active\ndir=/mnt/Data/Docker\nmounted=1\n").gone, false);
    assert.equal(D.parse("active=active\ndir=\n").gone, false);
});

test("plan: a whole drive or a used folder gets a Docker subfolder; a store is adopted; formats Docker cannot use refused", () => {
    const at = o => Object.entries(o).map(([k, v]) => k + "=" + v).join("\n");
    assert.deepEqual(D.plan(at({ real: "/mnt/Data", mount: 1, used: 1, fs: "btrfs", free: 9 }), ""), { action: "move", dir: "/mnt/Data/Docker", free: 9, weak: "" });
    assert.deepEqual(D.plan(at({ real: "/mnt/Data/x", fs: "ext4", free: 9 }), ""), { action: "move", dir: "/mnt/Data/x", free: 9, weak: "" });
    assert.deepEqual(D.plan(at({ real: "/mnt/Data/x", store: 1, used: 1, fs: "ext4", free: 9 }), ""), { action: "adopt", dir: "/mnt/Data/x", free: 9, weak: "" });
    assert.equal(D.plan(at({ real: "/mnt/Data/x", fs: "ntfs3" }), "").error, "fs");
    assert.equal(D.plan(at({ real: "/mnt/Data/x", fs: "ext4", store: 1 }), "/mnt/Data/x").error, "same");
    assert.equal(D.plan(at({ real: "/mnt/Data", fs: "ext4", mount: 1 }), "/mnt/Data/Docker").error, "same");
    assert.equal(D.plan(at({ real: "/etc", fs: "ext4", used: 1 }), "").error, "folder");
    assert.equal(D.plan("", "").error, "folder");
});

test("checkArgv: a folder above that others can write to is named, so the page can warn (R2#2)", () => {
    const a = D.checkArgv("/usr/share/new"), r = spawnSync(a[0], a.slice(1), { encoding: "utf8" }).stdout;
    assert.doesNotMatch(r, /^weak=/m);
    assert.equal(D.plan("real=/mnt/Data/x\nfs=ext4\nfree=9\nweak=/mnt/Data\n", "").weak, "/mnt/Data");
});

test("checkArgv: what it prints is what plan reads", t => {
    const d = fs.mkdtempSync(path.join(os.homedir(), ".sell-dockersetup-"));
    t.after(() => fs.rmSync(d, { recursive: true, force: true }));
    const look = p => { const a = D.checkArgv(p); return spawnSync(a[0], a.slice(1), { encoding: "utf8" }).stdout; };
    assert.match(look(path.join(d, "new/deep")), /^real=.*\/new\/deep\nfs=\w+\nfree=\d+\nweak=\/.*\n$/);
    fs.mkdirSync(path.join(d, "s/docker"), { recursive: true }); fs.mkdirSync(path.join(d, "s/containerd"));
    assert.match(look(path.join(d, "s")), /^used=1$/m);
    fs.writeFileSync(path.join(d, "s", D.MARK), "");
    assert.match(look(path.join(d, "s")), /^store=1$/m);
});

test("argv: the helper gets only safe folders; every error it can give has a text", () => {
    assert.deepEqual(D.argv("move", "/mnt/Data/Docker"), ["pkexec", D.HELPER, "move", "/mnt/Data/Docker"]);
    assert.deepEqual(D.argv("reset"), ["pkexec", D.HELPER, "reset"]);
    for (const bad of ["/", "/mnt/Data", "/home/me", "/etc/x", "/mnt/Data/a\nb", "/mnt/Data/50%", "x", "", undefined]) assert.equal(D.argv("move", bad), null, String(bad));
    assert.equal(D.argv("rm", "/mnt/Data/Docker"), null);
    const codes = new Set([...read("scripts/docker-dir.sh").matchAll(/\bdie (\w+) "/g)].map(m => m[1]));
    codes.delete("usage");
    assert.deepEqual([...codes].filter(c => !D.ERRORS[c]), []);
    assert.equal(D.errorText("cp: noise\ndocker-dir: [space] not enough\n"), D.ERRORS.space);
    assert.equal(D.errorText("polkit said no\n"), "polkit said no");
});

test("cleanPath, bytes", () => {
    assert.equal(D.cleanPath(" ~/a/ ", "/home/u"), "/home/u/a");
    assert.equal(D.cleanPath("file:///mnt/Data/", "/h"), "/mnt/Data");
    assert.equal(D.bytes(1261000000), "1.3 GB");
    assert.equal(D.bytes(0), "0 B");
});

test("every error text is translated", () => {
    const { DICT } = require("../lib/i18n.js");
    assert.deepEqual(Object.values(D.ERRORS).filter(k => !Array.isArray(DICT[k]) || DICT[k].length !== 2), []);
});

test("the Docker page says why Docker was not started when the data folder was not the one recorded (F1′)", () => {
    assert.match(D.READ_SH, /refused=\$\(head -n1 \/run\/hoangducdt\/docker-verify 2>\/dev\/null\)/);
    assert.equal(D.parse("active=inactive\nrefused=verify /var/lib/docker is not the folder recorded\n").refused, D.ERRORS.verify);
    assert.equal(D.parse("active=inactive\nrefused=layout x\n").refused, D.ERRORS.layout);
    assert.equal(D.parse("active=active\nrefused=\n").refused, "");
    assert.match(D.ERRORS.verify, /chọn lại/);
    assert.match(read("modules/settings/pages/DockerPage.qml"), /page\.st\.refused && !page\.st\.active \? I18n\.tr\(page\.st\.refused\)/);
});
