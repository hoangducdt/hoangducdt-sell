// 6.157.1: the wired card's name — the root helper scripts/lan-name.sh (pkexec) on an isolated tree,
// its install + polkit action, and the argvs the shell builds (lib/netprofile.js)
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const P = require("../lib/netprofile.js");

const helper = (args, link, sysfs) => spawnSync("bash", [path.join(__dirname, "../scripts/lan-name.sh"), ...args],
    { encoding: "utf8", env: { ...process.env, LAN_LINK: link, LAN_SYSFS: sysfs } });
function card(sysfs, dev, { mac = "02:00:5e:10:00:01", type = "1", device = true, wireless = false } = {}) {
    const d = path.join(sysfs, dev);
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, "address"), mac + "\n");
    fs.writeFileSync(path.join(d, "type"), type + "\n");
    if (device) fs.mkdirSync(path.join(d, "device"));
    if (wireless) fs.mkdirSync(path.join(d, "wireless"));
}
const DOT = "[Match]\nMACAddress=02:00:5e:10:00:01\n\n[Link]\nName=MyLan\n";

test("lan-name.sh: set names the card by its MAC; clear removes; junk refused; a foreign file untouched", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "hd-lan-")), link = path.join(d, "network", "10-lan.link"), sys = path.join(d, "sys");
    try {
        card(sys, "enp7s0"); card(sys, "wlan0", { wireless: true }); card(sys, "docker0", { device: false });
        card(sys, "nomac", { mac: "" });
        let r = helper(["set", "enp7s0", "lan0"], link, sys);
        assert.equal(r.status, 0, r.stderr);
        const t = fs.readFileSync(link, "utf8");
        assert.match(t, /^# hoangducdt/);
        assert.match(t, /^\[Match\]\nMACAddress=02:00:5e:10:00:01\n\n\[Link\]\nName=lan0\n$/m);
        assert.deepStrictEqual(P.parseLink(t), { mac: "02:00:5e:10:00:01", name: "lan0" });
        for (const bad of [["set", "enp7s0", "bad name"], ["set", "enp7s0", "a".repeat(16)], ["set", "enp7s0", "eth0"], ["set", "enp7s0", "lo"],
                           ["set", "../etc", "lan1"], ["set", "..", "lan1"], ["set", "wlan0", "lan1"], ["set", "docker0", "lan1"],
                           ["set", "missing", "lan1"], ["set", "nomac", "lan1"], ["set", "enp7s0", "lan1\nName=x"], ["nope"]])
            assert.notEqual(helper(bad, link, sys).status, 0, JSON.stringify(bad));
        assert.match(fs.readFileSync(link, "utf8"), /^Name=lan0$/m, "a refused call changes nothing");
        assert.equal(helper(["clear"], link, sys).status, 0);
        assert.throws(() => fs.readFileSync(link), { code: "ENOENT" });
        assert.equal(helper(["clear"], link, sys).status, 0, "nothing to clear: fine");
        // the installer's file is ours too; someone else's is never touched
        fs.writeFileSync(link, DOT);
        assert.deepStrictEqual(P.parseLink(DOT), { mac: "02:00:5e:10:00:01", name: "MyLan" });
        assert.equal(helper(["set", "enp7s0", "lan2"], link, sys).status, 0);
        assert.match(fs.readFileSync(link, "utf8"), /^Name=lan2$/m);
        const foreign = "[Match]\nMACAddress=02:00:5e:10:00:01\n\n[Link]\nName=x\nMTUBytes=9000\n";
        fs.writeFileSync(link, foreign);
        assert.notEqual(helper(["set", "enp7s0", "lan3"], link, sys).status, 0);
        assert.notEqual(helper(["clear"], link, sys).status, 0);
        assert.equal(fs.readFileSync(link, "utf8"), foreign);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("lan-name: installed as a root helper with its own polkit action, removed on uninstall", () => {
    const inst = fs.readFileSync(path.join(__dirname, "../scripts/install.sh"), "utf8");
    assert.match(inst, /"scripts\/lan-name\.sh:\$SYSROOT\/usr\/lib\/hoangducdt\/lan-name:755"/);
    assert.match(inst, /"\$sys\/usr\/lib\/hoangducdt\/lan-name"/);
    const pol = fs.readFileSync(path.join(__dirname, "../packages/polkit/org.hoangducdt.sell.policy"), "utf8");
    assert.match(pol, /org\.freedesktop\.policykit\.exec\.path">\/usr\/lib\/hoangducdt\/lan-name</);
    assert.equal(P.LAN_HELPER, "/usr/lib/hoangducdt/lan-name");
});

test("lanNameArgv / lanNameCheck: the name the helper takes; set, then the profile bound to it", () => {
    assert.strictEqual(P.lanNameCheck("lan0"), "");
    assert.strictEqual(P.lanNameCheck("bad name"), "name");
    assert.strictEqual(P.lanNameCheck("eth1"), "reserved");
    assert.deepStrictEqual(P.lanNameArgvs({ uuid: "a1", device: "enp7s0", iface: "enp7s0" }, "lan0"), [
        ["pkexec", P.LAN_HELPER, "set", "enp7s0", "lan0"],
        ["nmcli", "connection", "modify", "uuid", "a1", "connection.interface-name", "lan0"]]);
    assert.strictEqual(P.lanNameArgvs({ uuid: "a1", device: "", iface: "" }, "lan0"), null, "the card is not known");
    assert.strictEqual(P.lanNameArgvs({ uuid: "a1", device: "enp7s0" }, "eth0"), null);
    assert.deepStrictEqual(P.parseLink("junk"), { mac: "", name: "" });
});

test("lanClearArgvs: the helper clears, the profile is no longer bound to a name", () => {
    assert.deepStrictEqual(P.lanClearArgvs({ uuid: "a1" }), [["pkexec", P.LAN_HELPER, "clear"],
        ["nmcli", "connection", "modify", "uuid", "a1", "connection.interface-name", ""]]);
    assert.strictEqual(P.lanClearArgvs({ uuid: "-x" }), null);
});
