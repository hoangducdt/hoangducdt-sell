const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../lib/perfextra.js");
const P = require("../lib/processes.js");

test("parseCores + coreUsages: per-core utilization deltas", () => {
    const s1 = "cpu 100 0 100 800 0\ncpu0 50 0 50 400 0\ncpu1 20 0 20 460 0\n";
    const s2 = "cpu 150 0 150 850 0\ncpu0 100 0 50 450 0\ncpu1 20 0 20 560 0\n";
    const u = E.coreUsages(E.parseCores(s1), E.parseCores(s2));
    assert.deepEqual(u, [{ id: 0, pct: 50 }, { id: 1, pct: 0 }]);
});

test("parseDiskStats + diskRates: physical disks only, skips partitions", () => {
    const d1 = "259 0 nvme0n1 10 0 1000 0 20 0 2000 0 0 100 0\n259 1 nvme0n1p1 5 0 500 0 10 0 1000 0 0 50 0\n";
    const d2 = "259 0 nvme0n1 10 0 3000 0 20 0 6000 0 0 600 0\n259 1 nvme0n1p1 5 0 500 0 10 0 1000 0 0 50 0\n";
    const r = E.diskRates(E.parseDiskStats(d1), E.parseDiskStats(d2), 2);
    assert.equal(r.length, 1);
    assert.equal(r[0].name, "nvme0n1");
    assert.equal(r[0].readBps, 2000 * 512 / 2);
    assert.equal(r[0].writeBps, 4000 * 512 / 2);
    assert.equal(r[0].busyPct, 25);
});

test("parseProcIo + procIoRates: per-process read+write throughput", () => {
    const p1 = E.parseProcIo("100 1000 2000\n200 500 500\n");
    const p2 = E.parseProcIo("100 5000 6000\n200 500 500\n");
    const r = E.procIoRates(p1, p2, 2);
    assert.equal(r[100], 4000);
    assert.equal(r[200], 0);
});

test("parseSsNet + procNetRates: per-process socket byte deltas", () => {
    const s1 = 'tcp ESTAB 0 0 10.0.0.2:443 1.1.1.1:443 users:(("firefox",pid=123,fd=45))\n\t cubic bytes_acked:1000 bytes_received:2000\n';
    const s2 = 'tcp ESTAB 0 0 10.0.0.2:443 1.1.1.1:443 users:(("firefox",pid=123,fd=45))\n\t cubic bytes_acked:5000 bytes_received:6000\n';
    const r = E.procNetRates(E.parseSsNet(s1), E.parseSsNet(s2), 2);
    assert.equal(r[123], 4000);
});

test("parseCpuInfo + parseMemExtra + parseUptime + parseGpuExtra + parseNetInfo", () => {
    const cpu = E.parseCpuInfo("Model name: AMD Ryzen 9 7950X\nCPU(s): 32\nCore(s) per socket: 16\nThread(s) per core: 2\nCPU max MHz: 5881.0000\nVirtualization: AMD-V\nL3 cache: 64 MiB\n");
    assert.equal(cpu.model, "AMD Ryzen 9 7950X");
    assert.equal(cpu.virt, "AMD-V");
    assert.equal(cpu.l3, "64 MiB");

    const mem = E.parseMemExtra("MemAvailable: 10000 kB\nBuffers: 500 kB\nCached: 2000 kB\nSwapTotal: 4000 kB\nSwapFree: 3000 kB\n");
    assert.equal(mem.cached, 2000 * 1024);
    assert.equal(mem.buffers, 500 * 1024);

    const up = E.parseUptime("90061.5 1234.0", "0.50 0.40 0.30 1/500 1234");
    assert.equal(up.uptime, "1d 1h 1m");
    assert.equal(up.load, "0.50, 0.40, 0.30");

    const gpu = E.parseGpuExtra("NVIDIA RTX 4090, 565.77, 4, 16, 35, 12, 8");
    assert.equal(gpu.pcie, "PCIe Gen4 x16");
    assert.equal(gpu.fanPct, 35);
    assert.equal(gpu.encPct, 12);

    const net = E.parseNetInfo(JSON.stringify([
        { ifname: "lo", operstate: "UNKNOWN", addr_info: [] },
        { ifname: "enp5s0", operstate: "UP", address: "aa:bb:cc:dd:ee:ff", addr_info: [{ family: "inet", local: "192.168.1.5", prefixlen: 24 }] }
    ]), "enp5s0 2500\n");
    assert.equal(net.length, 1);
    assert.equal(net[0].speedMbps, 2500);
    assert.deepEqual(net[0].addrs, ["192.168.1.5/24"]);
});

test("parseServices + filterServices + serviceActionArgv rejects unsafe unit names", () => {
    const raw = "#units\nNetworkManager.service loaded active running Network Manager\nbluetooth.service loaded inactive dead Bluetooth service\n\n#files\nNetworkManager.service enabled\nbluetooth.service disabled\ncups.service disabled\n";
    const list = E.parseServices(raw);
    assert.equal(list.length, 3);
    assert.equal(list[0].unit, "NetworkManager.service");
    assert.equal(list[0].fileState, "enabled");
    assert.equal(E.filterServices(list, "blue").length, 1);
    assert.deepEqual(E.serviceActionArgv("NetworkManager.service", "restart", "system"), ["pkexec", "systemctl", "restart", "NetworkManager.service"]);
    assert.deepEqual(E.serviceActionArgv("pipewire.service", "restart", "user"), ["systemctl", "--user", "restart", "pipewire.service"]);
    assert.equal(E.serviceActionArgv("--bad.service", "start", "user"), null);
    assert.equal(E.serviceActionArgv("foo;rm -rf /.service", "start", "system"), null);
    assert.equal(E.serviceActionArgv("pipewire.service", "mask", "user"), null);
});

test("processes: topArgv allUsers and filterRows", () => {
    assert.deepEqual(P.topArgv("alice", true), ["env", "LC_ALL=C", "top", "-b", "-n", "2", "-d", "1", "-o", "%CPU", "-w", "512"]);
    const rows = [
        { key: "app:1", name: "firefox", pid: 1, members: [{ name: "Web Content", pid: 99 }] },
        { key: "app:2", name: "kitty", pid: 2, members: [{ name: "kitty", pid: 2 }] }
    ];
    assert.equal(P.filterRows(rows, "99").length, 1);
    assert.equal(P.filterRows(rows, "kit")[0].name, "kitty");
});
