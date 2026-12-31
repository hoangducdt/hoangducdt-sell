const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../lib/perfextra.js");
const P = require("../lib/processes.js");

test("parseCores + coreUsages: per-core utilization deltas", () => {
    const s1 = "cpu 100 0 100 800 0\ncpu0 50 0 50 400 0\ncpu1 20 0 20 460 0\n";
    const s2 = "cpu 150 0 150 850 0\ncpu0 100 0 50 450 0\ncpu1 20 0 20 560 0\n";
    const u = E.coreUsages(E.parseCores(s1), E.parseCores(s2));
    assert.deepEqual(u, [{ id: 0, pct: 50, kernelPct: 0 }, { id: 1, pct: 0, kernelPct: 0 }]);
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

test("P1+P2+P6: parseServices tags scope, skips @.service templates, allows \\xNN escapes", () => {
    const raw = "#units\nsystemd-fsck@dev-disk-by\\x2duuid-abc.service loaded active exited FSCK\ngetty@.service loaded inactive dead Getty\n\n#files\ngetty@.service enabled\nsystemd-fsck@dev-disk-by\\x2duuid-abc.service static\n";
    const list = E.parseServices(raw, "system");
    assert.equal(list.length, 1);
    assert.equal(list[0].unit, "systemd-fsck@dev-disk-by\\x2duuid-abc.service");
    assert.equal(list[0].scope, "system");
    assert.equal(E.serviceActionArgv("getty@.service", "start", "system"), null);
    assert.equal(E.serviceActionArgv("getty@.service", "stop", "system"), null);
    assert.equal(E.serviceActionArgv("getty@.service", "restart", "system"), null);
    assert.deepEqual(
        E.serviceActionArgv("systemd-fsck@dev-disk-by\\x2duuid-abc.service", "restart", "system"),
        ["pkexec", "systemctl", "restart", "systemd-fsck@dev-disk-by\\x2duuid-abc.service"]
    );
});

test("P3: serviceError surfaces stderr and stays silent on polkit cancel (exit 126)", () => {
    assert.equal(E.serviceError(0, ""), "");
    assert.equal(E.serviceError(126, "Error executing command as another user: Request dismissed"), "");
    assert.equal(E.serviceError(1, "Failed to start foo.service: Unit not found.\nSee logs"), "Failed to start foo.service: Unit not found.");
});

test("P4: formatRate shows em-dash for unknown null/undefined and 0 B/s for real zero; withIo preserves null", () => {
    assert.equal(E.formatRate(null), "—");
    assert.equal(E.formatRate(undefined), "—");
    assert.equal(E.formatRate(0), "0 B/s");
    const list = P.withIo([{ pid: 1 }, { pid: 2 }], { 1: 0 }, { 2: 500 });
    assert.equal(list[0].io, 0);
    assert.equal(list[0].net, null);
    assert.equal(list[1].io, null);
    assert.equal(list[1].net, 500);
});

test("procDetail + serviceDetail parsers and safe argv builders", () => {
    assert.equal(E.procDetailArgv("abc"), null);
    assert.ok(Array.isArray(E.procDetailArgv(1234)));
    const pd = E.parseProcDetail("#cmd\n/usr/bin/firefox --profile x\n#cwd\n/home/user\n#threads\n42\n#fds\n120\n");
    assert.equal(pd.cmd, "/usr/bin/firefox --profile x");
    assert.equal(pd.cwd, "/home/user");
    assert.equal(pd.threads, 42);
    assert.equal(pd.fds, 120);

    assert.equal(E.serviceDetailArgv("getty@.service", "system"), null);
    assert.ok(Array.isArray(E.serviceDetailArgv("NetworkManager.service", "system")));
    const sd = E.parseServiceDetail("#props\nMainPID=777\nMemoryCurrent=10485760\nFragmentPath=/usr/lib/systemd/system/nm.service\n#logs\nline 1\nline 2\n");
    assert.equal(sd.mainPid, "777");
    assert.equal(sd.fragmentPath, "/usr/lib/systemd/system/nm.service");
    assert.equal(sd.logs, "line 1\nline 2");
});

test("parseDiskMeta + ejectDiskArgv: disk model, kind, formatted size, system flag, SMART, safe eject", () => {
    const lsblk = JSON.stringify({
        blockdevices: [
            {
                name: "nvme0n1", model: "Samsung 990 PRO", size: 1000000000000, rota: false, tran: "nvme", rm: false,
                children: [{ name: "nvme0n1p1", mountpoints: ["/"], fssize: 900000000000 }]
            },
            {
                name: "sda", model: "SanDisk Ultra", size: 32000000000, rota: false, tran: "usb", rm: true,
                children: [{ name: "sda1", mountpoints: ["/run/media/u/usb"], fssize: 30000000000 }]
            }
        ]
    });
    const U = "org.freedesktop.UDisks2.", B = "/org/freedesktop/UDisks2/block_devices/";
    const smart = JSON.stringify({ data: [{
        [B + "nvme0n1"]: { [U + "Block"]: { Drive: { data: "/d/n" } } }, [B + "sda"]: { [U + "Block"]: { Drive: { data: "/d/a" } } },
        "/d/n": { [U + "NVMe.Controller"]: { SmartUpdated: { data: 5 }, SmartCriticalWarning: { data: [] } } },
        "/d/a": { [U + "Drive.Ata"]: { SmartEnabled: { data: true }, SmartUpdated: { data: 5 }, SmartFailing: { data: true } } }
    }] });
    const meta = E.parseDiskMeta(lsblk, smart);
    assert.equal(meta.nvme0n1.kind, "NVMe");
    assert.equal(meta.nvme0n1.isSystem, true);
    assert.equal(meta.nvme0n1.removable, false);
    assert.equal(meta.nvme0n1.formatted, 900000000000);
    assert.equal(meta.nvme0n1.smart, "ok");
    assert.equal(meta.sda.kind, "USB");
    assert.equal(meta.sda.removable, true);
    assert.equal(meta.sda.smart, "warn");
    assert.ok(Array.isArray(E.ejectDiskArgv("sda")));
    assert.equal(E.ejectDiskArgv("sda;rm -rf /"), null);
});

test("parseNetDev + netRates + parseWifiInfo + parseFans", () => {
    const d1 = "Inter-|\n face |bytes\n  lo: 100 0 0 0 0 0 0 0 100 0\nwlan0: 1000 0 0 0 0 0 0 0 2000 0\n";
    const d2 = "Inter-|\n face |bytes\n  lo: 200 0 0 0 0 0 0 0 200 0\nwlan0: 5000 0 0 0 0 0 0 0 10000 0\n";
    const r = E.netRates(E.parseNetDev(d1), E.parseNetDev(d2), 2);
    assert.equal(r.wlan0.rxBps, 2000);
    assert.equal(r.wlan0.txBps, 4000);
    assert.equal(r.wlan0.rxTotal, 5000);
    assert.equal(r.wlan0.txTotal, 10000);
    const wifi = E.parseWifiInfo("wlan0:yes:Home:5G:82\nwlan0:no:Other:40\n", "");
    assert.equal(wifi.wlan0.ssid, "Home:5G");
    assert.equal(wifi.wlan0.signal, 82);
    const fans = E.parseFans("CPU Fan\t1450\nCase Fan\t900\n");
    assert.equal(fans.length, 2);
    assert.equal(fans[0].rpm, 1450);
    assert.deepEqual(E.parseFans(""), []);
});

test("parseCpuLive + parseMemBreakdown + parseRamModules + extended GPU + serviceStateKeys", () => {
    const live = E.parseCpuLive("4200000\n4400000\n", "312\n", "0.5 0.4 0.3 2/1850 9999\n", "12480\t0\t9223372036854775807\n");
    assert.equal(live.curMhz, 4300);
    assert.equal(live.processes, 312);
    assert.equal(live.threads, 1850);
    assert.equal(live.handles, 12480);

    const mb = E.parseMemBreakdown(
        "MemTotal: 16000000 kB\nMemFree: 2000000 kB\nBuffers: 500000 kB\nCached: 3000000 kB\nSReclaimable: 500000 kB\nMemAvailable: 5500000 kB\n",
        "209715200 104857600 0 0 0\n"
    );
    assert.equal(mb.zram, 104857600);
    assert.equal(mb.cache, 4000000 * 1024);
    assert.ok(mb.used > 0 && mb.usedPct > 0 && mb.usedPct < 1);

    const ram = E.parseRamModules("MEMORY_DEVICE_0_SIZE=17179869184\nMEMORY_DEVICE_0_TYPE=DDR5\nMEMORY_DEVICE_0_CONFIGURED_SPEED_MTS=6000\nMEMORY_DEVICE_1_PRESENT=0");
    assert.deepEqual(ram, { slots: 2, usedSlots: 1, type: "DDR5", speed: "6000 MT/s" });
    assert.equal(E.parseRamModules(""), null);

    const gpu = E.parseGpuExtra("NVIDIA RTX 4090, 565.77, 4, 16, 35, 12, 8, 2520, 10501, 145.5, 450.0");
    assert.equal(gpu.gfxMhz, 2520);
    assert.equal(gpu.memMhz, 10501);
    assert.equal(gpu.powerW, 145.5);
    assert.equal(gpu.powerLimitW, 450);

    const st = E.serviceStateKeys("active", "running");
    assert.equal(st.activeKey, "Đang chạy");
    assert.equal(st.subKey, "hoạt động");
    assert.deepEqual(E.pushHist({ a: [1, 2, 3] }, "a", 4, 3), [2, 3, 4]);
    assert.equal(E.procActionError(0, ""), "");
    assert.equal(E.procActionError(1, "kill: (1) - Operation not permitted"), "Không đủ quyền (tiến trình thuộc người dùng khác)");
    assert.equal(E.procActionError(1, "kill: (99999) - No such process"), "");
});

test("parseRamModules: reads what udev shows without root", () => {
    const text = ["MEMORY_ARRAY_MAX_CAPACITY=137438953472", "MEMORY_DEVICE_0_SIZE=8589934592", "MEMORY_DEVICE_0_TYPE=DDR4", "MEMORY_DEVICE_0_SPEED_MTS=3200",
        "MEMORY_DEVICE_0_CONFIGURED_SPEED_MTS=2133", "MEMORY_DEVICE_1_PRESENT=0", "MEMORY_DEVICE_1_TYPE=Unknown", "MEMORY_ARRAY_NUM_DEVICES=4"].join("\n");
    assert.deepEqual(E.parseRamModules(text), { slots: 4, usedSlots: 1, type: "DDR4", speed: "2133 MT/s" });
    assert.equal(E.parseRamModules(""), null);
    assert.ok(E.hwStaticArgv().join(" ").includes("udevadm info"));
});

test("wifi: names with a colon are read, and measuring never starts a scan", () => {
    assert.equal(E.parseWifiInfo("wlan0:yes:Quán\\: tầng 2:61", "").wlan0.ssid, "Quán: tầng 2");
    assert.ok(E.hwSnapshotArgv().join(" ").includes("dev wifi list --rescan no"));
});

test("SMART: health is read from what udisks publishes for each drive", () => {
    const U = "org.freedesktop.UDisks2.", D = "/org/freedesktop/UDisks2/drives/", B = "/org/freedesktop/UDisks2/block_devices/";
    const v = data => ({ data });
    const block = drive => ({ [U + "Block"]: { Drive: v(D + drive) } });
    const ata = (failing, at) => ({ [U + "Drive.Ata"]: { SmartEnabled: v(true), SmartUpdated: v(at), SmartFailing: v(failing) } });
    const nvme = list => ({ [U + "NVMe.Controller"]: { SmartUpdated: v(9), SmartCriticalWarning: v(list) } });
    const json = JSON.stringify({ data: [{
        [B + "sda"]: block("a"), [B + "sdb"]: block("b"), [B + "sdc"]: block("c"), [B + "nvme0n1"]: block("n"), [B + "nvme1n1"]: block("w"), [B + "zram0"]: block("none"),
        [D + "a"]: ata(false, 9), [D + "b"]: ata(true, 9), [D + "c"]: ata(false, 0), [D + "n"]: nvme([]), [D + "w"]: nvme(["spare"])
    }] });
    assert.deepEqual(E.parseSmartMap(json), { sda: "ok", sdb: "warn", nvme0n1: "ok", nvme1n1: "warn" });
    assert.deepEqual(E.parseSmartMap("oops"), {});
});

test("eject: a busy partition stops the power-off, a disk without partitions is unmounted too", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "eject-"));
    const run = (rows, busy) => {
        fs.writeFileSync(path.join(dir, "lsblk"), "#!/bin/sh\nprintf '" + rows + "'\n", { mode: 0o755 });
        fs.writeFileSync(path.join(dir, "udisksctl"), "#!/bin/sh\necho \"$1 $4\" >> " + dir + "/log\n[ \"$1 $4\" != 'unmount " + busy + "' ]\n", { mode: 0o755 });
        fs.rmSync(path.join(dir, "log"), { force: true });
        const [cmd, ...args] = E.ejectDiskArgv("sdz");
        const r = require("node:child_process").spawnSync(cmd, args, { env: { PATH: dir + ":" + process.env.PATH } });
        return [r.status === 0, fs.readFileSync(path.join(dir, "log"), "utf8").trim().split("\n")];
    };
    assert.deepEqual(run("/dev/sdz vfat /run/media/x\\n", ""), [true, ["unmount /dev/sdz", "power-off /dev/sdz"]]);
    assert.deepEqual(run("/dev/sdz\\n/dev/sdz1 vfat /m\\n", "/dev/sdz1"), [false, ["unmount /dev/sdz1"]]);
    assert.deepEqual(run("/dev/sdz\\n/dev/sdz1 crypto_LUKS\\n/dev/mapper/l ext4 /m\\n", ""), [true, ["unmount /dev/mapper/l", "lock /dev/sdz1", "power-off /dev/sdz"]]);
    fs.rmSync(dir, { recursive: true });
});

test("services: an error without text and an empty journal are told in words", () => {
    assert.equal(E.serviceError(1, ""), "Không thực hiện được");
    assert.equal(E.parseServiceDetail("#props\nMainPID=0\n\n#logs\n-- No entries --\n").logs, "");
});

test("parseGpuList: multi-GPU NVIDIA + AMD + Intel sysfs, deduplicates NVIDIA by PCI bus ID", () => {
    const nv = [
        "NVIDIA GeForce RTX 4090, 565.77, 4, 16, 35, 12, 8, 2520, 10501, 220.5, 450.0, 00000000:01:00.0",
        "NVIDIA GeForce RTX 3060, 565.77, 3, 16, 0, 0, 0, 1800, 7500, 45.0, 170.0, 00000000:02:00.0"
    ].join("\n");
    const drm = [
        "card0\t0x10de\tnvidia\t0000:01:00.0\t16.0 GT/s PCIe\t16\t\t\t\t\t\t\t\t\t\t",
        "card1\t0x1002\tamdgpu\t0000:03:00.0\t16.0 GT/s PCIe\t16\t42\t2147483648\t8589934592\t1850\t1000\t125000000\t220000000\t1450\t62000\tRadeon RX 7800 XT",
        "card2\t0x8086\ti915\t0000:00:02.0\t\t\t\t\t\t1100\t\t\t\t\t\tIntel Graphics"
    ].join("\n");
    const list = E.parseGpuList(nv, drm);
    assert.equal(list.length, 4);
    assert.equal(list[0].name, "NVIDIA GeForce RTX 4090");
    assert.equal(list[0].id, "0000:01:00.0");
    assert.equal(list[1].name, "NVIDIA GeForce RTX 3060");
    assert.equal(list[2].name, "Radeon RX 7800 XT");
    assert.equal(list[2].driver, "amdgpu");
    assert.equal(list[2].pcie, "PCIe Gen4 x16");
    assert.equal(list[2].busyPct, 42);
    assert.equal(list[2].gfxMhz, 1850);
    assert.equal(list[2].memMhz, 1000);
    assert.equal(list[2].powerW, 125);
    assert.equal(list[2].powerLimitW, 220);
    assert.equal(list[2].fanRpm, 1450);
    assert.equal(list[2].tempC, 62);
    assert.equal(list[3].name, "Intel Graphics");
    assert.equal(list[3].driver, "i915");
    assert.equal(list[3].gfxMhz, 1100);
    assert.ok(E.hwSnapshotArgv().join(" ").includes("#gpudrm"));
    assert.ok(!/nvidia-smi[^;]*head -n1/.test(E.hwSnapshotArgv().join(" ")));
});

test("coreUsages kernelPct and clampRefreshMs", () => {
    const s1 = "cpu0 100 0 20 800 0 10 10\n";
    const s2 = "cpu0 120 0 50 850 0 15 15\n";
    const u = E.coreUsages(E.parseCores(s1), E.parseCores(s2));
    assert.equal(u[0].pct, 54.5);
    assert.equal(u[0].kernelPct, 36.4);
    assert.deepEqual(E.REFRESH_RATES, [1000, 2000, 5000, 0]);
    assert.equal(E.clampRefreshMs(1000), 1000);
    assert.equal(E.clampRefreshMs(0), 0);
    assert.equal(E.clampRefreshMs(999), 2000);
    assert.equal(E.clampRefreshMs("bad"), 2000);
});

test("the graphics card reader finds an AMD card's load, memory, clocks and heat in the system files", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-drm-"));
    try {
        const put = (f, text) => { const p = path.join(d, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text + "\n"); };
        for (const [f, text] of Object.entries({ vendor: "0x1002", uevent: "DRIVER=amdgpu\nPCI_SLOT_NAME=0000:ff:1f.7", current_link_speed: "16.0 GT/s PCIe", current_link_width: "16", gpu_busy_percent: "37", mem_info_vram_used: "1073741824", mem_info_vram_total: "8589934592",
            pp_dpm_sclk: "0: 500Mhz\n1: 2100Mhz *", pp_dpm_mclk: "0: 96Mhz\n1: 1000Mhz *", "hwmon/hwmon3/power1_average": "85000000", "hwmon/hwmon3/power1_cap": "200000000", "hwmon/hwmon3/fan1_input": "1200", "hwmon/hwmon3/temp1_input": "61000" })) put("card1/device/" + f, text);
        put("card1-DP-1/status", "connected");
        const argv = E.hwSnapshotArgv(), at = argv.findIndex(a => a.includes("#gpudrm"));
        const script = argv[at].slice(argv[at].indexOf("for d in /sys/class/drm")).split("done")[0] + "done";
        const r = spawnSync("sh", ["-c", script.replace("/sys/class/drm", d)], { encoding: "utf8" });
        const [g, more] = E.parseGpuList("", r.stdout);
        assert.strictEqual(more, undefined);
        const { pci, driver, pcie, busyPct, vramUsed, vramTotal, gfxMhz, memMhz, powerW, powerLimitW, fanRpm, tempC } = g;
        assert.deepStrictEqual({ pci, driver, pcie, busyPct, vramUsed, vramTotal, gfxMhz, memMhz, powerW, powerLimitW, fanRpm, tempC }, { pci: "0000:ff:1f.7", driver: "amdgpu", pcie: "PCIe Gen4 x16", busyPct: 37, vramUsed: 1073741824, vramTotal: 8589934592, gfxMhz: 2100, memMhz: 1000, powerW: 85, powerLimitW: 200, fanRpm: 1200, tempC: 61 });
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
