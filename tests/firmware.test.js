const test = require("node:test");
const assert = require("node:assert/strict");
const F = require("../lib/firmware.js");

const devices = JSON.stringify({ Devices: [
    { Name: "SSD 980", Vendor: "Samsung", Version: "3B4QFXO7", DeviceId: "310f45f1" + "a".repeat(32), Flags: ["updatable", "internal"] },
    { Name: "UEFI dbx", Vendor: "Microsoft", Version: "20250902", DeviceId: "362301da" + "b".repeat(32), Flags: ["updatable", "needs-reboot"] },
    { DeviceId: "c".repeat(40), Plugin: "gpio" },                                    // no name, not updatable
    { Name: "Webcam", Version: "1", DeviceId: "d".repeat(40), Flags: ["internal"] }  // not updatable
] }, null, 2);
const updates = JSON.stringify({ Devices: [
    { Name: "UEFI dbx", DeviceId: "362301da" + "b".repeat(32), Version: "20250902", Flags: ["updatable", "needs-reboot"],
      Releases: [{ Version: "20260707", Urgency: "high", Summary: "UEFI Secure Boot Forbidden Signature Database" }, { Version: "20260402" }] }
] }, null, 2);

test("parse: updatable devices only, with the newest release and whether it needs a reboot", () => {
    const r = F.parse("@devices\n" + devices + "\n@updates\n" + updates + "\n");
    assert.equal(r.missing, false);
    assert.deepEqual(r.devices.map(d => d.name), ["UEFI dbx", "SSD 980"]);     // ones with an update first
    const dbx = r.devices[0];
    assert.deepEqual(dbx.update, { version: "20260707", summary: "UEFI Secure Boot Forbidden Signature Database", urgency: "high", reboot: true });
    assert.equal(r.devices[1].update, null);
    assert.equal(r.devices[1].vendor, "Samsung");
    assert.equal(r.count, 1);
});

test("parse: no updates (fwupdmgr prints text, not JSON), no fwupd, broken output", () => {
    const r = F.parse("@devices\n" + devices + "\n@updates\nNo updatable devices\n");
    assert.equal(r.count, 0);
    assert.equal(r.devices.length, 2);
    assert.equal(F.parse("@missing\n").missing, true);
    assert.deepEqual(F.parse("garbage").devices, []);
});

test("updateArgv: a device id of 40 hex characters, in the terminal's command form", () => {
    const id = "362301da" + "b".repeat(32);
    assert.deepEqual(F.updateArgv(id), ["fwupdmgr", "update", id]);
    assert.equal(F.updateArgv("--force"), null);
    assert.equal(F.updateArgv("abc"), null);
});

test("LIST_SH: says @missing without fwupdmgr", () => {
    const r = require("node:child_process").spawnSync("/bin/sh", ["-c", F.LIST_SH, "sh", "0"], { env: { PATH: "/nonexistent" }, encoding: "utf8" });
    assert.equal(r.stdout.trim(), "@missing");
});

// audit 10 R1#14: edge cases
test("edge: device list without updates or valid flags", () => {
    assert.deepEqual(F.parse(null), { missing: false, devices: [], count: 0 });
    assert.deepEqual(F.parse('@devices\n{"Devices":{}}').devices, []);
    const d = { Name: "Dock", DeviceId: "a".repeat(40), Flags: "updatable" };
    assert.deepEqual(F.parse("@devices\n" + JSON.stringify({ Devices: [d] })).devices, []);
});

test("edge: missing releases and optional release fields", () => {
    const a = "a".repeat(40), b = "b".repeat(40);
    const devs = [a, b].map(DeviceId => ({ DeviceId, Name: DeviceId[0], Flags: ["updatable"] }));
    const ups = [{ DeviceId: a }, { DeviceId: b, Releases: [{ Version: "2" }] }];
    const r = F.parse("@devices\n" + JSON.stringify({ Devices: devs }) + "\n@updates\n" + JSON.stringify({ Devices: ups }));
    assert.equal(r.count, 1);
    assert.deepEqual(r.devices[0], { id: b, name: "b", vendor: "", version: "",
        update: { version: "2", summary: "", urgency: "", reboot: false } });
    assert.equal(r.devices[1].update, null);
});

// audit 10 R1#14 (found by the edge tests): a null device / update in fwupdmgr's JSON threw
test("parse: null devices and updates are skipped", () => {
    const r = require("../lib/firmware.js").parse('@devices\n{"Devices":[null]}\n@updates\n{"Devices":[null]}');
    assert.deepEqual(r.devices, []);
});
