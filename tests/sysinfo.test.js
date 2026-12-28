const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../lib/sysinfo.js");

test("cpuUsage from two /proc/stat cpu lines", () => {
  const a = "cpu  100 0 100 800 0 0 0 0 0 0";
  const b = "cpu  150 0 150 900 0 0 0 0 0 0";
  assert.equal(S.cpuUsage(a, b), 0.5);
  assert.equal(S.cpuUsage("", b), 0);
  assert.equal(S.cpuUsage(b, b), 0);
});

test("memory from /proc/meminfo", () => {
  const m = S.memInfo("MemTotal:       32757956 kB\nMemFree: 1 kB\nMemAvailable:   11804956 kB\n");
  assert.equal(m.total, 32757956 * 1024);
  assert.equal(m.used, (32757956 - 11804956) * 1024);
  assert.ok(Math.abs(m.usage - 0.6396) < 0.001);
  assert.equal(S.memInfo("").usage, 0);
});

test("cpu temperature from sensors -j (k10temp Tctl / coretemp Package)", () => {
  const amd = { "k10temp-pci-00c3": { Adapter: "PCI", Tctl: { temp1_input: 61.5 } } };
  assert.equal(S.cpuTemp(amd), 61.5);
  const intel = { "coretemp-isa-0000": { "Package id 0": { temp1_input: 48 } } };
  assert.equal(S.cpuTemp(intel), 48);
  assert.equal(S.cpuTemp({}), -1);
});

test("nvidia-smi csv line", () => {
  assert.deepEqual(S.nvidia("83, 65, 11742, 12288, NVIDIA GeForce RTX 3060"),
    { usage: 0.83, temp: 65, memUsed: 11742, memTotal: 12288, power: -1, name: "NVIDIA GeForce RTX 3060" });
  assert.equal(S.nvidia("garbage"), null);
});

test("cava raw ascii line → normalised bars", () => {
  assert.deepEqual(S.cava("0;500;1000;", 1000), [0, 0.5, 1]);
  assert.deepEqual(S.cava("", 1000), []);
});

test("formatBytes", () => {
  assert.equal(S.formatBytes(1536), "1.5 KiB");
  assert.equal(S.formatBytes(32757956 * 1024), "31.2 GiB");
});

test("netDev parses /proc/net/dev per interface", () => {
    const txt = `Inter-|   Receive                                                |  Transmit
 face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed
    lo: 1000 10 0 0 0 0 0 0 1000 10 0 0 0 0 0 0
enp5s0: 5000 50 0 0 0 0 0 0 7000 70 0 0 0 0 0 0
 wlan0: 300 3 0 0 0 0 0 0 400 4 0 0 0 0 0 0`;
    const d = S.netDev(txt);
    assert.deepEqual(d.enp5s0, { rx: 5000, tx: 7000 });
    assert.deepEqual(d.wlan0, { rx: 300, tx: 400 });
    assert.ok(d.lo);
});

test("netRate: bytes/s for one interface or auto (sum, no lo/virtual)", () => {
    const a = { lo: { rx: 0, tx: 0 }, enp5s0: { rx: 1000, tx: 2000 }, wlan0: { rx: 0, tx: 0 }, docker0: { rx: 0, tx: 0 } };
    const b = { lo: { rx: 9e9, tx: 9e9 }, enp5s0: { rx: 3000, tx: 2500 }, wlan0: { rx: 1000, tx: 0 }, docker0: { rx: 5e9, tx: 0 } };
    assert.deepEqual(S.netRate(a, b, 2, "enp5s0"), { rx: 1000, tx: 250 });
    assert.deepEqual(S.netRate(a, b, 2, "auto"), { rx: 1500, tx: 250 });
    assert.deepEqual(S.netRate(null, b, 2, "auto"), { rx: 0, tx: 0 });
    assert.deepEqual(S.netRate(a, b, 2, "missing"), { rx: 0, tx: 0 });
    assert.deepEqual(S.netIfaces(b), ["enp5s0", "wlan0"]);
});

test("dfFiles keys usage by the requested path, from one df for every path", () => {
    const txt = "File          1B-blocks        Used\n/             1000 250\n/mnt/a  b dir  4000 1000\n/home/x       1000 500\n/zero 0 0\n";
    const d = S.dfFiles(txt);
    assert.deepEqual(d["/"], { total: 1000, used: 250, usage: 0.25 });
    assert.equal(d["/mnt/a  b dir"].usage, 0.25);
    assert.equal(d["/home/x"].usage, 0.5);
    assert.equal(d["/zero"], undefined);
    assert.equal(d["File"], undefined);
    assert.deepEqual(S.dfFiles(""), {});
});

test("SysInfo runs a single df for every path (no sh loop)", () => {
    const qml = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/SysInfo.qml"), "utf8");
    assert.match(qml, /\["df", "-B1", "--output=file,size,used", "--"\]\.concat\(root\.mounts\)/);
    assert.doesNotMatch(qml, /for m; do/);
});

test("needsOf: only what the cells show is read (audit R5#5)", () => {
    assert.deepEqual(S.needsOf(["cpu", "ram"]), { gpu: false, temp: false, disk: false, power: false, paths: [], hw: [], fast: true });
    assert.deepEqual(S.needsOf(["vram", "disk:/mnt/D", "temp"]), { gpu: true, temp: true, disk: true, power: false, paths: ["/mnt/D"], hw: [], fast: true });
    assert.deepEqual(S.needsOf(null), { gpu: true, temp: true, disk: true, power: false, paths: ["/"], hw: [], fast: true });
});

test("gpuProbe: the cards on the PCI bus, their sysfs files, whether nvidia-smi exists", () => {
    const p = S.gpuProbe("amd /sys/bus/pci/devices/0000:03:00.0\namdtemp /sys/bus/pci/devices/0000:03:00.0/hwmon/hwmon3/temp1_input\nnvidia /sys/bus/pci/devices/0000:01:00.0\nsmi\n");
    assert.equal(p.amd, "/sys/bus/pci/devices/0000:03:00.0");
    assert.equal(p.amdTemp, "/sys/bus/pci/devices/0000:03:00.0/hwmon/hwmon3/temp1_input");
    assert.equal(p.nvidia, "/sys/bus/pci/devices/0000:01:00.0");
    assert.equal(p.smi, true);
    assert.deepEqual(S.gpuProbe(""), { nvidia: "", nvidiaBoot: "", amd: "", amdTemp: "", amdPower: "", amdName: "", smi: false, cards: 0, intel: false });
});

test("nvidiaStream: one long-running nvidia-smi only when the NVIDIA card is the only display card", () => {
    assert.equal(S.nvidiaStream(S.gpuProbe("card\nnvidia /sys/x\nsmi\n")), true);
    assert.equal(S.nvidiaStream(S.gpuProbe("card\ncard\nnvidia /sys/x\nsmi\n")), false);
    assert.equal(S.nvidiaStream(S.gpuProbe("card\nnvidia /sys/x\n")), false);
    assert.equal(S.nvidiaStream(S.gpuProbe("card\namd /sys/y\n")), false);
    assert.equal(S.nvidiaStream(null), false);
});

test("the GPU probe script counts every display card (Intel included)", () => {
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/SysInfo.qml"), "utf8");
    assert.match(src, /0x03\*\) echo card;/);
});

test("amdGpu: busy %, VRAM in MiB, temperature in °C — the same shape as nvidia()", () => {
    assert.deepEqual(S.amdGpu("37\n", String(2 * 1048576 * 1024), String(8 * 1048576 * 1024), "54000\n"), { usage: 0.37, temp: 54, memUsed: 2048, memTotal: 8192, power: -1, name: "" });
    assert.equal(S.amdGpu("", "", "", ""), null);
});

test("an NVIDIA card that sleeps (runtime PM) is not woken to be measured", () => {
    assert.equal(S.gpuAwake("suspended\n"), false);
    assert.equal(S.gpuAwake("active\n"), true);
    assert.equal(S.gpuAwake(""), true);
});

test("cpuTempFile: the hwmon file sensors would read (k10temp/coretemp/zenpower; Tctl, Tdie, Package id 0)", () => {
    const lines = [
        "nvme\tComposite\t/sys/class/hwmon/hwmon0/temp1_input",
        "k10temp\tTccd1\t/sys/class/hwmon/hwmon3/temp3_input",
        "k10temp\tTctl\t/sys/class/hwmon/hwmon3/temp1_input"].join("\n");
    assert.equal(S.cpuTempFile(lines), "/sys/class/hwmon/hwmon3/temp1_input");
    assert.equal(S.cpuTempFile("coretemp\tCore 0\t/a\ncoretemp\tPackage id 0\t/b\n"), "/b");
    assert.equal(S.cpuTempFile("zenpower\tTdie\t/z\n"), "/z");
    assert.equal(S.cpuTempFile("nvme\tComposite\t/n\n"), "");
    assert.equal(S.cpuTempFile(""), "");
    assert.equal(S.milliC("57875\n"), 57.875);
    assert.equal(S.milliC(""), -1);
});

test("smoothGpu: the GPU reading is a moving average (one redrawn frame inside nvidia-smi's short window read as 15–30 %)", () => {
    const g = (u, t) => ({ usage: u, temp: t, memUsed: 1000, memTotal: 12288, name: "X" });
    assert.deepStrictEqual(S.smoothGpu(null, g(0.3, 50)), g(0.3, 50));
    let v = S.smoothGpu(null, g(0.03, 50));
    v = S.smoothGpu(v, g(0.31, 50));
    assert.ok(v.usage > 0.03 && v.usage < 0.15, String(v.usage));
    for (let i = 0; i < 6; i++) v = S.smoothGpu(v, g(0.9, 60));
    assert.ok(v.usage > 0.8, String(v.usage));
    assert.equal(v.temp, 60);
    assert.equal(S.smoothGpu(v, null), null);
});

test("usageKeys: a CPU cell also asks for the CPU temperature", () => {
    assert.deepEqual(S.usageKeys(["cpu", "ram"]), ["cpu", "ram", "temp"]);
    assert.deepEqual(S.usageKeys(["ram", "net"]), ["ram", "net"]);
    assert.deepEqual(S.usageKeys(["cpu", "temp"]), ["cpu", "temp"]);
    assert.equal(S.needsOf(S.usageKeys(["cpu"])).temp, true);
});

test("UsageWidget acquires with usageKeys", () => {
    const s = require("node:fs").readFileSync(__dirname + "/../modules/widgets/UsageWidget.qml", "utf8");
    assert.match(s, /SysInfo\.acquire\(Sys\.usageKeys\(cells\), true\)/);
});

test("4.7.7: AMD — the dGPU (boot_vga 0) over the APU's, its own temperature; asleep → not read", () => {
    const p = S.gpuProbe("card\namd /sys/a 1\namdtemp /sys/a/hwmon/hwmon1/temp1_input\ncard\namd /sys/b 0\namdtemp /sys/b/hwmon/hwmon4/temp1_input\n");
    assert.equal(p.amd, "/sys/b");
    assert.equal(p.amdTemp, "/sys/b/hwmon/hwmon4/temp1_input");
    assert.equal(p.cards, 2);
    assert.equal(S.gpuProbe("card\namd /sys/a 1\n").amd, "/sys/a");
    assert.equal(S.gpuProbe("card\namd /sys/a\n").amd, "/sys/a");
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/SysInfo.qml"), "utf8");
    assert.match(src, /boot_vga/);
    const amd = src.slice(src.indexOf("} else if (probe.amd) {"), src.indexOf("id: gpuProbe"));
    assert.ok(amd.indexOf("gpuAwake") >= 0 && amd.indexOf("gpuAwake") < amd.indexOf("amdBusy.reload"), "runtime_status checked before gpu_busy_percent is read");
});

test("gpuProbe notes Intel cards; gpuHint says why the GPU gauge is hidden", () => {
    const p = S.gpuProbe("card\nintel /sys/bus/pci/devices/0000:00:02.0\n");
    assert.equal(p.intel, true);
    assert.equal(S.gpuHint(p), "intel");
    assert.equal(S.gpuHint(S.gpuProbe("card\nnvidia /sys/x\n")), "smi");
    assert.equal(S.gpuHint(S.gpuProbe("")), "none");
    assert.equal(S.gpuHint(null), "none");
});

test("sysinfo: resourceList — known ids in the user's order, once each; the old \"disk\" is disk:/", () => {
    assert.deepEqual(S.resourceList(undefined, ["cpu"]), ["cpu"]);
    assert.deepEqual(S.resourceList(["disk", "x", "cpu", "cpu", 3, "disk:/mnt/Data", "net", "disk:/", "temp"]), ["disk:/", "cpu", "disk:/mnt/Data", "net", "temp"]);
    assert.deepEqual(S.resourcePaths(["cpu", "disk", "disk:/mnt/Data"]), ["/", "/mnt/Data"]);
});
test("sysinfo: perfOptions — the widget's options; an older config's sources / style carried over", () => {
    assert.deepEqual(S.perfOptions(undefined), { rows: [["cpu", "gpu", "ram", "disk:/"]], layout: "rings", looks: {}, iface: "auto" });
    assert.deepEqual(S.perfOptions({ sources: ["disk", "cpu"], style: "bars" }), { rows: [["disk:/", "cpu"]], layout: "bars", looks: {}, iface: "auto" });
    const o = { rows: [["cpu", "temp"], ["net"]], layout: "text", looks: { cpu: "rings" }, iface: "enp5s0", sources: ["ram"], style: "bars" };
    assert.deepEqual(S.perfOptions(o), { rows: [["cpu", "temp"], ["net"]], layout: "text", looks: { cpu: "rings" }, iface: "enp5s0" });
    assert.deepEqual(S.perfOptions({ sources: [] }).rows, [["cpu"]]);
});
test("sysinfo: pushHistory appends one sample per source, keeps the last N, missing values skipped", () => {
    let h = S.pushHistory({}, { cpu: 0.5, gpu: null, ram: 0.25 }, 3);
    assert.deepEqual(h, { cpu: [0.5], ram: [0.25] });
    for (let i = 0; i < 4; i++) h = S.pushHistory(h, { cpu: i / 10, ram: 2 }, 3);
    assert.deepEqual(h.cpu, [0.1, 0.2, 0.3]);
    assert.deepEqual(h.ram, [1, 1, 1], "clamped to 0..1");
});
test("sysinfo: a process's CPU as a share of the whole machine (top gives % of one core)", () => {
    assert.equal(S.cpuShare(400, 16), 25);
    assert.equal(S.cpuShare(12.8, 16), 0.8);
    assert.equal(S.cpuShare(50, 0), 50, "unknown core count: as given");
});

test("resourceRead: value (0..1 or null) and bar text of every resource; '—' when not read", () => {
    const s = { cpu: 0.123, cpuTemp: 43.4, mem: { usage: 0.28 }, gpu: { usage: 0.22, temp: 58, memUsed: 2054, memTotal: 12288 },
                disks: { "/": { usage: 0.13 }, "/mnt/Data": { usage: 0.5 } }, net: { rx: 2048, tx: 0 } };
    assert.deepEqual(["cpu", "temp", "gpu", "gputemp", "vram", "ram", "net", "disk", "disk:/mnt/Data"].map(k => S.resourceRead(k, s).text),
        ["12%", "43°", "22%", "58°", "17%", "28%", "↓2.0 KiB/s ↑0 B/s", "13%", "50%"]);
    assert.equal(S.resourceRead("temp", s).value, 0.434);
    assert.equal(S.resourceRead("net", s).value, null);
    const none = { cpu: 0, cpuTemp: -1, mem: { usage: 0 }, gpu: null, disks: {} };
    assert.deepEqual(["temp", "gpu", "gputemp", "vram", "disk:/x", "net"].map(k => S.resourceRead(k, none).text), ["—", "—", "—", "—", "—", "—"]);
    assert.deepEqual(S.needsOf(["gputemp", "disk", "disk:/mnt/Data"], true).paths, ["/", "/mnt/Data"]);
    assert.equal(S.needsOf(["gputemp"], true).gpu, true);
});

test("nvidia-smi csv line with power.draw (Game HUD, 5.72.3); [N/A] power → -1; the old five columns still read", () => {
  assert.deepEqual(S.nvidia("83, 65, 11742, 12288, 170.52, NVIDIA GeForce RTX 3060"),
    { usage: 0.83, temp: 65, memUsed: 11742, memTotal: 12288, power: 170.52, name: "NVIDIA GeForce RTX 3060" });
  assert.equal(S.nvidia("83, 65, 11742, 12288, [N/A], NVIDIA GeForce RTX 3060").power, -1);
  assert.equal(S.nvidia("83, 65, 11742, 12288, NVIDIA GeForce RTX 3060").power, -1);
});

test("amdGpu: power from hwmon power1_average (µW → W), -1 when unreadable", () => {
  assert.equal(S.amdGpu("37", "0", "0", "54000", "45000000\n").power, 45);
  assert.equal(S.amdGpu("37", "0", "0", "54000", "").power, -1);
});

test("raplWatts: package power from two energy_uj readings; counter wrap; unusable readings → null", () => {
  assert.equal(S.raplWatts(1e6, 0, 3e6, 1000, 2 ** 32), 2);
  const max = 262143328850;
  assert.equal(S.raplWatts(max - 1e6, 0, 1e6, 1000, max), 2);
  assert.equal(S.raplWatts(1e6, 1000, 3e6, 1000, max), null);
  assert.equal(S.raplWatts(NaN, 0, 3e6, 1000, max), null);
  assert.equal(S.raplWatts(5e6, 0, 3e6, 1000, NaN), null);
});

test("needsOf: power asked by key; a holder's own beat (Game HUD) is its own — the others keep 2 s / 5 s (5.73 M6)", () => {
  assert.equal(S.needsOf(["cpu", "power"], false).power, true);
  assert.equal(S.needsOf(["cpu"], false).power, false);
  assert.equal(S.period({ a: S.needsOf(["cpu"], true), b: S.needsOf(["gpu"], false, 500) }), S.FAST_MS);
  assert.equal(S.period({ a: S.needsOf(["cpu"], true), b: S.needsOf(["gpu"], true, 500) }), S.GLANCE_MS);
  assert.equal(S.fastPeriod({ a: S.needsOf(["cpu"], true), b: S.needsOf(["gpu"], false, 500) }), 500);
  assert.equal(S.fastPeriod({ b: S.needsOf(["gpu"], false, 100) }), 250);
  assert.equal(S.fastPeriod({ a: S.needsOf(["cpu"], true) }), 0);
});

test("gpuProbe: the AMD card's power1_average (Game HUD power cell)", () => {
  const p = S.gpuProbe("amd /sys/d/0000:03:00.0\namdpower /sys/d/0000:09:00.0/hwmon/hwmon5/power1_average\namdpower /sys/d/0000:03:00.0/hwmon/hwmon3/power1_average\n");
  assert.equal(p.amdPower, "/sys/d/0000:03:00.0/hwmon/hwmon3/power1_average");
  assert.equal(S.gpuProbe("").amdPower, "");
});

test("lspciName: the card's model as lspci -mm names it (the part in brackets when there is one)", () => {
  assert.equal(S.lspciName('03:00.0 "VGA compatible controller" "Advanced Micro Devices, Inc. [AMD/ATI]" "Navi 32 [Radeon RX 7700 XT / 7800 XT]" -rc8 "Sapphire" "Device 2426"'), "Radeon RX 7700 XT / 7800 XT");
  assert.equal(S.lspciName('00:02.0 "VGA compatible controller" "Intel Corporation" "Alder Lake-P GT2 [Iris Xe Graphics]" -r0c'), "Iris Xe Graphics");
  assert.equal(S.lspciName('00:02.0 "VGA compatible controller" "Intel Corporation" "HD Graphics 620" -r02'), "HD Graphics 620");
  assert.equal(S.lspciName(""), "");
});

test("gpuProbe + amdGpu: the AMD card's own name (read once), not a fixed \"AMD GPU\"", () => {
  const p = S.gpuProbe('amd /sys/d/0000:03:00.0\ngpuname /sys/d/0000:03:00.0 03:00.0 "VGA compatible controller" "Advanced Micro Devices, Inc. [AMD/ATI]" "Navi 32 [Radeon RX 7700 XT / 7800 XT]"\n');
  assert.equal(p.amdName, "Radeon RX 7700 XT / 7800 XT");
  assert.equal(S.amdGpu("37", "0", "0", "54000", "", p.amdName).name, "Radeon RX 7700 XT / 7800 XT");
  assert.equal(S.amdGpu("37", "0", "0", "54000", "", "").name, "");
});

test("nvidiaStream: an NVIDIA boot card beside an iGPU streams; a laptop dGPU (boot_vga 0) does not", () => {
    const p = S.gpuProbe("card\ncard\nintel /sys/i\nnvidia /sys/n 1\nsmi\n");
    assert.equal(p.nvidia, "/sys/n");
    assert.equal(S.nvidiaStream(p), true);
    assert.equal(S.nvidiaStream(S.gpuProbe("card\ncard\namd /sys/a 1\nnvidia /sys/n 0\nsmi\n")), false);
    assert.equal(S.nvidiaStream(S.gpuProbe("card\nnvidia /sys/n\nsmi\n")), true, "one card, no boot_vga file");
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/SysInfo.qml"), "utf8");
    assert.match(src, /0x10de\) echo "nvidia \$d \$\(cat "\$d\/boot_vga" 2>\/dev\/null\)";;/);
});

test("perfView: only known values, grouped by app unless turned off, recording only when asked", () => {
    assert.deepEqual(S.perfView(undefined), { group: true, sort: "cpu", span: 2, record: false });
    assert.deepEqual(S.perfView({ group: false, sort: "vram", span: 60, record: true }), { group: false, sort: "vram", span: 60, record: true });
    assert.deepEqual(S.perfView({ group: 0, sort: "x", span: 7, record: "yes" }), { group: true, sort: "cpu", span: 2, record: false });
});

test("trail: two minutes in detail, an hour in ten-second averages, and no more than that", () => {
    const t0 = 1e12, trail = S.newTrail();
    for (let i = 0; i <= 2 * 1800; i++) S.trailAdd(trail, t0 + i * 2000, { cpu: i % 2, gpu: null });
    const now = t0 + 2 * 1800 * 2000;
    assert.ok(trail.fine.length <= 63, String(trail.fine.length));
    assert.ok(trail.coarse.length <= 362, String(trail.coarse.length));
    const [fine] = S.trailLines(trail, "cpu", now, 2);
    assert.ok(fine.length >= 60 && fine[0][0] < 0.02 && fine.at(-1)[0] === 1);
    const hour = S.trailLines(trail, "cpu", now, 60);
    assert.equal(hour.length, 1);
    assert.ok(hour[0].slice(1, -1).every(p => p[1] >= 0.4 && p[1] <= 0.6), "averaged");
    assert.deepEqual(S.trailLines(trail, "gpu", now, 60), []);
});

test("trail: time without samples is a gap, not a line; a clock set back does not leave points in the future", () => {
    const trail = S.newTrail(), t0 = 1e12;
    for (const s of [0, 5, 10, 70, 75]) S.trailAdd(trail, t0 + s * 1000, { cpu: 0.5 });
    assert.deepEqual(S.trailLines(trail, "cpu", t0 + 75000, 2).map(l => l.length), [3, 2]);
    assert.deepEqual(S.trailLines(trail, "cpu", t0 + 75000, 15).map(l => l.length), [2, 1]);
    S.trailAdd(trail, t0 - 60000, { cpu: 0.1 });
    assert.equal(trail.fine.length, 1);
    assert.ok(trail.coarse.every(b => b.t <= t0 - 60000));
});
