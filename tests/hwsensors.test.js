const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../lib/sysinfo.js");

// the probe's lines: <chip name>\t<device dir basename>\t<input file>\t<label>
const PROBE = [
  "nvme\tnvme0\t/sys/class/hwmon/hwmon0/temp1_input\tComposite",
  "nvme\tnvme1\t/sys/class/hwmon/hwmon1/temp1_input\tComposite",
  "k10temp\t0000:00:18.3\t/sys/class/hwmon/hwmon3/temp1_input\tTctl",
  "k10temp\t0000:00:18.3\t/sys/class/hwmon/hwmon3/temp3_input\tTccd1",
  "nct6798\tnct6775.656\t/sys/class/hwmon/hwmon4/fan2_input\t",
  "nct6798\tnct6775.656\t/sys/class/hwmon/hwmon4/in0_input\tVcore",
  "iwlwifi_1\t\t/sys/class/hwmon/hwmon5/temp1_input\t",
  "junk line",
  "x\ty\t/sys/class/hwmon/hwmon9/power1_input\t",
].join("\n");

test("hwmon probe → one sensor per input, stable ids (same-name chips told apart by device)", () => {
  const l = S.hwSensors(PROBE);
  assert.deepEqual(l.map(s => s.id), [
    "hw:iwlwifi_1/temp1",
    "hw:k10temp@0000:00:18.3/temp1",
    "hw:k10temp@0000:00:18.3/temp3",
    "hw:nct6798@nct6775.656/fan2",
    "hw:nct6798@nct6775.656/in0",
    "hw:nvme@nvme0/temp1",
    "hw:nvme@nvme1/temp1",
  ]);
  const f = l.find(s => s.id.endsWith("fan2"));
  assert.equal(f.kind, "fan");
  assert.equal(f.path, "/sys/class/hwmon/hwmon4/fan2_input");
  assert.equal(f.label, "fan2");                      // no label file: the input's own name
  assert.equal(f.chip, "nct6798");
  assert.equal(l.find(s => s.id === "hw:nvme@nvme1/temp1").label, "Composite");
  assert.deepEqual(S.hwSensors(""), []);
  // the same id twice (one chip listed twice): once
  assert.equal(S.hwSensors(PROBE + "\n" + PROBE).length, 7);
});

test("hwmon raw values → °C / RPM / V", () => {
  assert.equal(S.hwValue("temp", "45500\n"), 45.5);
  assert.equal(S.hwValue("fan", "1234"), 1234);
  assert.equal(S.hwValue("fan", "0"), 0);               // a stopped fan is a reading
  assert.equal(S.hwValue("in", "1104"), 1.104);
  assert.equal(S.hwValue("temp", ""), null);
  assert.equal(S.hwValue("fan", "x"), null);
});

test("hw ids are resources: kept by resourceList, read by resourceRead", () => {
  assert.ok(S.isHw("hw:nvme@nvme0/temp1"));
  assert.ok(S.isHw("hw:it87/in3"));
  assert.ok(!S.isHw("hw:it87/power1"));
  assert.ok(!S.isHw("hw:/temp1"));
  assert.deepEqual(S.resourceList(["cpu", "hw:it87/fan1", "hw:bad", "hw:it87/fan1"], []), ["cpu", "hw:it87/fan1"]);
  const r = { hw: { "hw:a/temp1": 61.6, "hw:a/fan1": 1530.4, "hw:a/in0": 1.1044, "hw:a/temp2": null } };
  assert.deepEqual(S.resourceRead("hw:a/temp1", r), { k: "hw:a/temp1", icon: "thermometer", value: 0.616, text: "62°" });
  assert.deepEqual(S.resourceRead("hw:a/fan1", r), { k: "hw:a/fan1", icon: "mode_fan", value: null, text: "1530rpm" });
  assert.deepEqual(S.resourceRead("hw:a/in0", r), { k: "hw:a/in0", icon: "bolt", value: null, text: "1.10V" });
  assert.equal(S.resourceRead("hw:a/temp2", r).text, "—");
  assert.equal(S.resourceRead("hw:a/temp9", {}).text, "—");
});

test("needsOf lists the hw sensors a holder shows; everything (null) reads none", () => {
  assert.deepEqual(S.needsOf(["cpu", "hw:a/fan1", "hw:b/temp2"], true).hw, ["hw:a/fan1", "hw:b/temp2"]);
  assert.deepEqual(S.needsOf(["cpu"], true).hw, []);
  assert.deepEqual(S.needsOf(null, true).hw, []);
  assert.deepEqual(S.hwWanted({ 1: { hw: ["hw:a/fan1"] }, 2: { hw: ["hw:a/fan1", "hw:b/in0"] }, 3: {} }), ["hw:a/fan1", "hw:b/in0"]);
});

test("hwTitle: chip · label, the device only when chips share a name", () => {
  const l = S.hwSensors(PROBE);
  assert.equal(S.hwTitle(l, "hw:k10temp@0000:00:18.3/temp3"), "k10temp · Tccd1");
  assert.equal(S.hwTitle(l, "hw:nvme@nvme1/temp1"), "nvme (nvme1) · Composite");
  assert.equal(S.hwTitle(l, "hw:gone/temp1"), "gone · temp1");    // not listed (yet): from the id
  assert.equal(S.hwTitle([], "cpu"), "");
});

// 6.61.1: the usage editor (bar module, Performance tab, Resources widget) keeps sensor cells
const W = require("../lib/widgets.js");
test("usage rows keep hw: cells; setCell swaps one sensor for another; toggleMetric pins one", () => {
  assert.deepEqual(W.usageRows({ rows: [["cpu", "hw:nvme@nvme0/temp1", "hw:x/power1"], ["hw:it87/fan1"]] }), [["cpu", "hw:nvme@nvme0/temp1"], ["hw:it87/fan1"]]);
  assert.deepEqual(W.setCell([["cpu", "hw:it87/fan1"]], "hw:it87/fan1", "hw:it87/fan2"), [["cpu", "hw:it87/fan2"]]);
  assert.deepEqual(W.toggleMetric([["cpu"]], "hw:it87/in0"), [["cpu", "hw:it87/in0"]]);
  assert.ok(W.TYPES.usage.schema[0].choices.some(c => c.value === "hw"));
  // the first sensor not shown yet ("" = all shown)
  const list = S.hwSensors(PROBE);
  assert.equal(W.freeSensor([["hw:iwlwifi_1/temp1"]], list), "hw:k10temp@0000:00:18.3/temp1");
  assert.equal(W.freeSensor([list.map(s => s.id)], list), "");
});
