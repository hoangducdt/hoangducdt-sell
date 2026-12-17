// 6.154: lib/wol.js — Wake-on-LAN: MACs checked, the magic packet, the socat command (sent to a local UDP port).
const test = require("node:test");
const assert = require("node:assert");
const dgram = require("dgram");
const { spawn, execSync } = require("child_process");
const W = require("../lib/wol.js");

test("parseMac(): the usual ways of writing one; anything else refused", () => {
    for (const s of ["AA:BB:cc:00:11:22", "aa-bb-cc-00-11-22", "aabb.cc00.1122", "aabbcc001122", " aa:bb:cc:00:11:22 "])
        assert.equal(W.parseMac(s), "aa:bb:cc:00:11:22", s);
    for (const s of ["", "aa:bb:cc:00:11", "aa:bb-cc:00:11:22", "gg:bb:cc:00:11:22", "00:00:00:00:00:00", "ff:ff:ff:ff:ff:ff", "aa:bb:cc:00:11:22:33", null])
        assert.equal(W.parseMac(s), null, String(s));
});

test("parseTarget(): MAC, then an optional broadcast[:port]", () => {
    assert.deepEqual(W.parseTarget("aabbcc001122"), { mac: "aa:bb:cc:00:11:22", broadcast: "255.255.255.255", port: 9 });
    assert.deepEqual(W.parseTarget("aabbcc001122 192.168.1.255:7"), { mac: "aa:bb:cc:00:11:22", broadcast: "192.168.1.255", port: 7 });
    for (const s of ["aabbcc001122 300.1.1.1", "aabbcc001122 host.lan", "aabbcc001122 10.0.0.255:0", "aabbcc001122 a b", "nope"])
        assert.equal(W.parseTarget(s), null, s);
    assert.equal(W.targetText({ mac: "aa:bb:cc:00:11:22", broadcast: "255.255.255.255", port: 9 }), "aa:bb:cc:00:11:22");
    assert.equal(W.targetText({ mac: "aa:bb:cc:00:11:22", broadcast: "10.0.0.255", port: 7 }), "aa:bb:cc:00:11:22 10.0.0.255:7");
});

test("cleanList(): bad MACs, empty and repeated names dropped", () => {
    assert.deepEqual(W.cleanList([{ name: "NAS", mac: "AA-BB-CC-00-11-22" }, { name: "NAS", mac: "aabbcc001133" }, { name: "", mac: "aabbcc001144" },
                                  { name: "PC", mac: "bad" }, { name: "TV", mac: "aabbcc001155", broadcast: "10.0.0.255", port: 7 }, null]),
                     [{ name: "NAS", mac: "aa:bb:cc:00:11:22", broadcast: "255.255.255.255", port: 9 }, { name: "TV", mac: "aa:bb:cc:00:11:55", broadcast: "10.0.0.255", port: 7 }]);
});

test("packet(): 6 × FF then the MAC 16 times (102 bytes)", () => {
    const p = W.packet("01:02:03:04:05:06");
    assert.equal(p.length, 102);
    assert.deepEqual(p.slice(0, 12), [255, 255, 255, 255, 255, 255, 1, 2, 3, 4, 5, 6]);
    assert.deepEqual(p.slice(96), [1, 2, 3, 4, 5, 6]);
    assert.equal(W.packet("x"), null);
    assert.equal(W.sendArgv({ mac: "x" }), null);
});

const hasSocat = (() => { try { execSync("command -v socat", { stdio: "ignore" }); return true; } catch (e) { return false; } })();
test("sendArgv(): the packet arrives whole (socat to a local UDP port)", { skip: !hasSocat }, async () => {
    const sock = dgram.createSocket("udp4");
    await new Promise(r => sock.bind(0, "127.0.0.1", r));
    const got = new Promise(r => sock.once("message", m => r(m)));
    const a = W.sendArgv({ mac: "00:1a:2b:3c:4d:5e", broadcast: "127.0.0.1", port: sock.address().port });
    const p = spawn(a[0], a.slice(1));
    const msg = await got;
    await new Promise(r => p.on("exit", r));
    sock.close();
    assert.deepEqual([...msg], W.packet("00:1a:2b:3c:4d:5e"));
});
