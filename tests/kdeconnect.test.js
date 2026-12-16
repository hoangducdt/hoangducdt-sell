// 6.29: phones over KDE Connect (kdeconnect-cli + the battery plugin's D-Bus properties).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { execFileSync } = require("node:child_process");
const K = require("../lib/kdeconnect.js");

function fake(dir, withCli) {
    const bin = path.join(dir, "bin");
    fs.mkdirSync(bin, { recursive: true });
    for (const t of ["sh", "timeout", "tr", "printf", "echo", "cat"]) {
        const p = execFileSync("sh", ["-c", "command -v " + t], { encoding: "utf8" }).trim();
        if (p.startsWith("/")) fs.symlinkSync(p, path.join(bin, t));
    }
    if (withCli) {
        fs.writeFileSync(path.join(bin, "kdeconnect-cli"), '#!/bin/sh\ncase "$*" in\n' +
            '"-l --id-name-only") printf "abc_123 Pixel 8\\nbad-id! Evil\\nold_tab Galaxy Tab\\n";;\n' +
            '"-a --id-only") printf "abc_123\\nbad-id!\\n";;\nesac\n', { mode: 0o755 });
        fs.writeFileSync(path.join(bin, "busctl"), '#!/bin/sh\ncase "$*" in *abc_123/battery*) printf "i 76\\nb true\\n";; esac\n', { mode: 0o755 });
    }
    return bin;
}

test("LIST_SH + parse: known devices, which are reachable, their battery; odd ids dropped", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kdec-"));
    const out = execFileSync(path.join(fake(dir, true), "sh"), ["-c", K.LIST_SH], { env: { PATH: path.join(dir, "bin") }, encoding: "utf8" });
    const r = K.parse(out);
    assert.equal(r.available, true);
    assert.deepEqual(r.devices, [
        { id: "abc_123", name: "Pixel 8", online: true, battery: 76, charging: true },
        { id: "old_tab", name: "Galaxy Tab", online: false, battery: -1, charging: false }
    ]);
    const none = fs.mkdtempSync(path.join(os.tmpdir(), "kdec-"));
    assert.deepEqual(K.parse(execFileSync(path.join(fake(none, false), "sh"), ["-c", K.LIST_SH], { env: { PATH: path.join(none, "bin") }, encoding: "utf8" })), { available: false, devices: [] });
    fs.rmSync(dir, { recursive: true }); fs.rmSync(none, { recursive: true });
});

test("actionArgv: ping / ring / share a file; ids and paths checked", () => {
    assert.deepEqual(K.actionArgv("abc_123", "ping"), ["kdeconnect-cli", "-d", "abc_123", "--ping"]);
    assert.deepEqual(K.actionArgv("abc_123", "ring"), ["kdeconnect-cli", "-d", "abc_123", "--ring"]);
    assert.deepEqual(K.actionArgv("abc_123", "share", "/home/u/a b.pdf"), ["kdeconnect-cli", "-d", "abc_123", "--share", "/home/u/a b.pdf"]);
    assert.equal(K.actionArgv("abc_123", "share", "rel.pdf"), null);
    assert.equal(K.actionArgv("-x", "ping"), null);
    assert.equal(K.actionArgv("abc_123", "unpair"), null);
});

test("batteryIcon: level and charging", () => {
    assert.equal(K.batteryIcon(-1, false), "smartphone");
    assert.equal(K.batteryIcon(90, false), "battery_full");
    assert.equal(K.batteryIcon(50, false), "battery_4_bar");
    assert.equal(K.batteryIcon(10, false), "battery_alert");
    assert.equal(K.batteryIcon(50, true), "battery_charging_full");
});

// 6.77: text / links / files to the phone
test("sendArgv: an absolute path or an http(s) link is shared, anything else goes as text", () => {
    const id = "abc_123";
    assert.deepEqual(K.sendArgv(id, "/home/u/a b.pdf"), ["kdeconnect-cli", "-d", id, "--share", "/home/u/a b.pdf"]);
    assert.deepEqual(K.sendArgv(id, " https://ex.com/x?y=1 "), ["kdeconnect-cli", "-d", id, "--share", "https://ex.com/x?y=1"]);
    assert.deepEqual(K.sendArgv(id, "hello\nworld"), ["kdeconnect-cli", "-d", id, "--share-text", "hello\nworld"]);
    assert.deepEqual(K.sendArgv(id, "-rf"), ["kdeconnect-cli", "-d", id, "--share-text", "-rf"]);   // after the flag: a value, not an option
    assert.equal(K.sendArgv(id, "   "), null);
    assert.equal(K.sendArgv("bad id!", "x"), null);
    assert.equal(K.sendArgv(id, "x".repeat(K.MAX_TEXT + 1)), null);
    assert.equal(K.kindOf("file:///etc/x"), "text");           // only http(s) links are opened on the phone
});

test("firstOnline: the device to send to when none is named", () => {
    assert.equal(K.firstOnline([{ id: "a", online: false }, { id: "b", online: true }, { id: "c", online: true }]), "b");
    assert.equal(K.firstOnline([{ id: "a", online: false }]), "");
    assert.equal(K.firstOnline(null), "");
});

// 6.100: find my phone — ring / ping from the launcher, a key or IPC
test("findTarget: the named phone when online, else the first online; none → null", () => {
    const devs = [{ id: "a", name: "Old", online: false }, { id: "b", name: "Pixel", online: true }, { id: "c", name: "Tab", online: true }];
    assert.deepEqual(K.findTarget(devs, ""), { id: "b", name: "Pixel" });
    assert.deepEqual(K.findTarget(devs, "c"), { id: "c", name: "Tab" });
    assert.equal(K.findTarget(devs, "a"), null);          // offline: nothing would ring
    assert.equal(K.findTarget(devs, "zz"), null);
    assert.equal(K.findTarget([], ""), null);
    assert.equal(K.findTarget(null, ""), null);
});

test("findRows: a ring and a ping row per online phone", () => {
    const rows = K.findRows([{ id: "a", name: "Old", online: false }, { id: "b", name: "Pixel", online: true }]);
    assert.deepEqual(rows, [{ id: "b", name: "Pixel", kind: "ring" }, { id: "b", name: "Pixel", kind: "ping" }]);
    assert.deepEqual(K.findRows(null), []);
});
