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
