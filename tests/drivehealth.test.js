const test = require("node:test");
const assert = require("node:assert/strict");
const H = require("../lib/drivehealth.js");
const T = require("../lib/i18n.js");

const v = (type, data) => ({ type, data });
const bytes = s => v("ay", [...Buffer.from(s + "\0")]);
const ata = (o = {}) => ({
    SmartSupported: v("b", true), SmartEnabled: v("b", true), SmartUpdated: v("t", 1797902479), SmartFailing: v("b", false),
    SmartPowerOnSeconds: v("t", 205772400), SmartTemperature: v("d", 308), SmartNumAttributesFailing: v("i", 0),
    SmartNumBadSectors: v("x", 0), SmartSelftestStatus: v("s", "success"), ...o
});
const nvme = (o = {}) => ({
    SmartUpdated: v("t", 1797902479), SmartCriticalWarning: v("as", []), SmartPowerOnHours: v("t", 7801),
    SmartTemperature: v("q", 312), SmartSelftestStatus: v("s", "success"), ...o
});
const drive = (id, model, sort, rot = 0) => ({ Id: v("s", id), Model: v("s", model), Vendor: v("s", ""), Size: v("t", 1000), SortKey: v("s", sort), RotationRate: v("i", rot) });
const reply = objs => JSON.stringify({ type: "a{oa{sa{sv}}}", data: [objs] });
const D = "/org/freedesktop/UDisks2/drives/", B = "/org/freedesktop/UDisks2/block_devices/";
const block = (d, dev) => ({ Drive: v("o", D + d), PreferredDevice: bytes(dev) });
const one = (iface, props, rot) => H.parse(reply({ [D + "a"]: { "org.freedesktop.UDisks2.Drive": drive("A", "M", "1", rot), [iface]: props } }))[0];
const ATA = "org.freedesktop.UDisks2.Drive.Ata", NVME = "org.freedesktop.UDisks2.NVMe.Controller";

test("parse: ATA and NVMe drives with their whole-disk device, sorted; drives without SMART interfaces skipped", () => {
    const out = H.parse(reply({
        [D + "sata"]: { "org.freedesktop.UDisks2.Drive": drive("SATA-1", "SSD 860", "sd_a"), [ATA]: ata() },
        [D + "nv"]: { "org.freedesktop.UDisks2.Drive": drive("NV-1", "SSD 970", "nvme1"), [NVME]: nvme() },
        [D + "usb"]: { "org.freedesktop.UDisks2.Drive": drive("USB", "Stick", "z") },
        [B + "sda1"]: { "org.freedesktop.UDisks2.Block": block("sata", "/dev/sda1"), "org.freedesktop.UDisks2.Partition": {} },
        [B + "sda"]: { "org.freedesktop.UDisks2.Block": block("sata", "/dev/sda") },
        [B + "nvme1n1"]: { "org.freedesktop.UDisks2.Block": block("nv", "/dev/nvme1n1") }
    }));
    assert.deepEqual(out.map(d => [d.key, d.name, d.dev, d.state, d.temp, d.hours, d.bad]), [
        ["NV-1", "SSD 970", "/dev/nvme1n1", "ok", 39, 7801, null],
        ["SATA-1", "SSD 860", "/dev/sda", "ok", 35, 57159, 0]
    ]);
});

test("parse: broken or empty replies give no drives", () => {
    for (const x of ["", null, "{}", "[]", "nope", '{"data":[]}', reply({})]) assert.deepEqual(H.parse(x), []);
});

test("ATA: failing flag → fail; bad sectors, a failing attribute or self-test error → warn; no reading → unknown", () => {
    assert.equal(one(ATA, ata({ SmartFailing: v("b", true) })).state, "fail");
    assert.deepEqual(one(ATA, ata({ SmartFailing: v("b", true) })).reasons, ["failing"]);
    assert.deepEqual(one(ATA, ata({ SmartNumBadSectors: v("x", 8) })).reasons, ["bad"]);
    assert.equal(one(ATA, ata({ SmartNumBadSectors: v("x", 8) })).state, "warn");
    assert.deepEqual(one(ATA, ata({ SmartNumAttributesFailing: v("i", 1) })).reasons, ["attribute"]);
    assert.deepEqual(one(ATA, ata({ SmartSelftestStatus: v("s", "error_read") })).reasons, ["selftest"]);
    assert.equal(one(ATA, ata({ SmartSelftestStatus: v("s", "inprogress") })).state, "ok");
    assert.equal(one(ATA, ata({ SmartEnabled: v("b", false) })).state, "unknown");
    const never = one(ATA, ata({ SmartUpdated: v("t", 0), SmartTemperature: v("d", 0), SmartNumBadSectors: v("x", -1) }));
    assert.deepEqual([never.state, never.temp, never.hours, never.bad], ["unknown", null, null, null]);
});

test("heat: a hard disk warns at 60 °C, a SATA SSD at 70 °C, NVMe only by its own flag", () => {
    assert.equal(one(ATA, ata({ SmartTemperature: v("d", 273.15 + 61) }), 7200).state, "warn");
    assert.equal(one(ATA, ata({ SmartTemperature: v("d", 273.15 + 61) }), 0).state, "ok");
    assert.equal(one(ATA, ata({ SmartTemperature: v("d", 273.15 + 71) }), 0).state, "warn");
    assert.equal(one(NVME, nvme({ SmartTemperature: v("q", 273 + 78) })).state, "ok");
    assert.deepEqual(one(NVME, nvme({ SmartCriticalWarning: v("as", ["temperature"]) })).reasons, ["heat"]);
});

test("NVMe: spare, degraded, readonly → fail; volatile_mem and unknown flags → warn", () => {
    for (const w of ["spare", "degraded", "readonly"]) assert.equal(one(NVME, nvme({ SmartCriticalWarning: v("as", [w]) })).state, "fail", w);
    for (const w of ["volatile_mem", "pmr_readonly", "other"]) assert.equal(one(NVME, nvme({ SmartCriticalWarning: v("as", [w]) })).state, "warn", w);
});

test("step: one notice per failing drive, remembered; healthy again clears it, no reading keeps it", () => {
    const f = { key: "A", state: "fail" }, ok = { key: "A", state: "ok" }, un = { key: "A", state: "unknown" };
    const a = H.step({}, [f, { key: "B", state: "warn" }]);
    assert.deepEqual(a, { seen: { A: true }, notices: [f] });
    assert.deepEqual(H.step(a.seen, [f]).notices, []);
    assert.deepEqual(H.step(a.seen, []).seen, { A: true });
    assert.deepEqual(H.step(a.seen, [un]).seen, { A: true });
    assert.deepEqual(H.step(a.seen, [ok]).seen, {});
    assert.deepEqual(H.parseSeen('{"A":true,"B":1}'), { A: true });
    assert.deepEqual(H.parseSeen("x"), {});
});

test("every reason and state has a translated text", () => {
    for (const m of [H.REASONS, H.STATES]) for (const k in m) assert.ok(T.DICT[m[k]], m[k]);
});

test("ARGV only reads: no SMART refresh, self-test or wake-up", () => {
    assert.ok(H.ARGV.includes("GetManagedObjects"));
    const src = require("node:fs").readFileSync(__dirname + "/../services/DriveHealth.qml", "utf8");
    assert.doesNotMatch(src + H.ARGV.join(" "), /SmartUpdate\b|Selftest|PmWakeup/);
});
