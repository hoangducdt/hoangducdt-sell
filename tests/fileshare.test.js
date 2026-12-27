const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../lib/fileshare.js");

test("sendable: real files only, folders and paths the tools cannot take are dropped", () => {
    const list = [{ p: "/a/x.jpg" }, { p: "/a/d", d: true }, { p: "/a/b%20c.txt" }, { p: "/a/x%FF" }, { p: "/a/y", b: true }];
    assert.deepEqual(S.sendable(list), ["/a/x.jpg", "/a/b c.txt"]);
    assert.deepEqual(S.sendable(null), []);
});

test("parsePaired: Bluetooth devices from bluetoothctl, names kept whole, junk ignored", () => {
    const text = "Device AA:BB:CC:DD:EE:FF Điện thoại của Lan\nDevice 11:22:33:44:55:66 Tai nghe\n[bluetooth]# junk\nDevice ZZ:BB:CC:DD:EE:FF bad\nDevice 11:22:33:44:55:66 Tai nghe\n";
    assert.deepEqual(S.parsePaired(text), [
        { mac: "AA:BB:CC:DD:EE:FF", name: "Điện thoại của Lan" },
        { mac: "11:22:33:44:55:66", name: "Tai nghe" }
    ]);
    assert.deepEqual(S.parsePaired(""), []);
    assert.deepEqual(S.pairedArgv(), ["bluetoothctl", "--timeout", "3", "devices", "Paired"]);
});

test("emailArgv: one --attach per file, none without files", () => {
    assert.deepEqual(S.emailArgv(["/a/x.jpg", "/a/-b.txt"]), ["xdg-email", "--attach", "/a/x.jpg", "--attach", "/a/-b.txt"]);
    assert.equal(S.emailArgv([]), null);
    assert.equal(S.emailArgv(["rel.txt"]), null);
});

test("btQueue: one file at a time to one device, the next one after each finishes", () => {
    const q = S.btQueue("AA:BB:CC:DD:EE:FF", ["/a/1", "/a/2"]);
    assert.deepEqual(q.map(x => x.file), ["/a/1", "/a/2"]);
    assert.deepEqual(S.btQueue("bad", ["/a/1"]), []);
    assert.deepEqual(S.btQueue("AA:BB:CC:DD:EE:FF", ["rel"]), []);
});

test("shareText: a short line about what will be sent", () => {
    assert.deepEqual(S.shareText(["/a/ảnh.jpg"]), { one: true, name: "ảnh.jpg", count: 1 });
    assert.deepEqual(S.shareText(["/a/1", "/a/2"]), { one: false, name: "", count: 2 });
});
