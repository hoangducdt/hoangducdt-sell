const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");

const root = path.join(__dirname, "..");
const daemon = path.join(root, "packages", "cpu-power", "cpu-power.py");
const unit = n => fs.readFileSync(path.join(root, "packages", "cpu-power", "hoangducdt-cpu-power." + n), "utf8");
const LOAD = "import importlib.util as u\ns=u.spec_from_file_location('m'," + JSON.stringify(daemon) + ")\nm=u.module_from_spec(s)\ns.loader.exec_module(m)\n";
const py = body => {
    const r = spawnSync("python3", ["-I", "-B", "-c", LOAD + body], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

function harness(t, opts) {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-power-"));
    fs.writeFileSync(path.join(d, "energy"), "0\n");
    fs.writeFileSync(path.join(d, "seat"), String(opts.seat ?? process.getuid()));
    const sock = path.join(d, "s");
    const body = LOAD + `
import socket
l=socket.socket(socket.AF_UNIX); l.bind(${JSON.stringify(sock)}); l.listen(16)
c=m.Counter(m.os.open(${JSON.stringify(path.join(d, "energy"))}, m.os.O_RDONLY), ${opts.max ?? 10 ** 12})
m.serve(l, [c] if ${opts.none ? "False" : "True"} else [], lambda: {int(open(${JSON.stringify(path.join(d, "seat"))}).read())}, tick=0.1, idle=0.5)
`;
    const p = spawn("python3", ["-I", "-B", "-c", body], { stdio: ["ignore", "inherit", "inherit"] });
    const done = new Promise(r => p.on("exit", r));
    let uj = 0;
    const beat = setInterval(() => { uj += (opts.watts ?? 50) * 10000; fs.writeFileSync(path.join(d, "energy.new"), uj + "\n"); fs.writeFileSync(path.join(d, "energy"), uj + "\n"); }, 10);
    t.after(() => { clearInterval(beat); p.kill(); fs.rmSync(d, { recursive: true }); });
    const connect = async () => {
        for (let i = 0; i < 100 && !fs.existsSync(sock); i++) await sleep(20);
        const c = net.connect(sock), got = { text: "", closed: false, c };
        c.on("data", x => got.text += x); c.on("close", () => got.closed = true); c.on("error", () => { got.closed = true; });
        return got;
    };
    return { d, done, connect, seat: v => fs.writeFileSync(path.join(d, "seat"), String(v)) };
}

test("watts: whole numbers, counters added up, the counter's wrap, nothing from a broken reading", () => {
    assert.equal(py("print(m.watts((0,[0]),(1,[45400000]),[10**12]))"), "45");
    assert.equal(py("print(m.watts((0,[0,0]),(2,[80000000,20000000]),[10**12]*2))"), "50");
    assert.equal(py("print(m.watts((0,[65532000000]),(1,[29389013]),[65532610987]))"), "30");
    assert.equal(py("print(m.watts((5,[0]),(5,[1]),[10**12]), m.watts((0,[None]),(1,[1]),[10**12]))"), "None None");
});

test("watts: a counter that went back to zero while the machine slept is not a wrap; a number no CPU can draw is dropped", () => {
    assert.equal(py("print(m.watts((0,[30000000000]),(3600,[5000000]),[65532610987]))"), "None");
    assert.equal(py("print(m.watts((0,[30000000000]),(1,[5000000]),[65532610987]))"), "None");
    assert.equal(py("print(m.watts((0,[0,0]),(1,[350000000,350000000]),[10**12]*2))"), "700");
    assert.match(fs.readFileSync(daemon, "utf8"), /clock_gettime\(time\.CLOCK_BOOTTIME\)/, "the clock counts the time asleep");
});

test("Sell waits between tries when the service turns it away, and never runs a script of the home folder as root by itself", () => {
    const src = fs.readFileSync(path.join(root, "services/CpuPower.qml"), "utf8"), i = src.indexOf("root.fails++; link.connected = true"), timer = src.slice(src.lastIndexOf("Timer {", i), i);
    assert.match(src, /interval: Proc\.restartPlan\(\{ fails: root\.fails \}, 0, \{ base: 3000, cap: 60000 \}\)\.delay/);
    assert.doesNotMatch(timer, /triggeredOnStart/);
    assert.match(src, /packaged: script\.startsWith\("\/usr\/"\)/);
    assert.match(src, /if \(!fixable \|\| setup\.running\) return;/, "root only runs what root owns: systemctl, or the packaged script");
    assert.match(src, /fixable: state === "broken" \|\| packaged && /);
    assert.equal(src.match(/pkexec/g).length, 1);
    assert.doesNotMatch(src, /\["sudo"|inTerminal/);
    assert.match(src, /Clipboard\.copyText\(root\.command\)/, "the person runs it");
});

test("only whole CPU packages are counted, not their cores nor the platform", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-zone-"));
    for (const [z, name] of [["intel-rapl:0", "package-0"], ["intel-rapl:1", "psys"], ["intel-rapl:2", "package-1"]]) {
        fs.mkdirSync(path.join(d, z));
        fs.writeFileSync(path.join(d, z, "name"), name + "\n");
        fs.writeFileSync(path.join(d, z, "max_energy_range_uj"), "1000\n");
        fs.writeFileSync(path.join(d, z, "energy_uj"), "5\n");
    }
    const open = z => `m.os.open(${JSON.stringify(path.join(d, z, "energy_uj"))}, m.os.O_RDONLY)`;
    assert.equal(py(`print([c.limit for c in m.counters([${["intel-rapl:0", "intel-rapl:1", "intel-rapl:2"].map(open)}])])`), "[1000, 1000]");
    fs.rmSync(d, { recursive: true });
});

test("the person at the machine gets whole watts every beat; every listener gets the same", async t => {
    const h = harness(t, {});
    const a = await h.connect(), b = await h.connect();
    await sleep(900);
    assert.match(a.text, /^(\d+\n){3,}$/, JSON.stringify(a.text));
    const [x, y] = [a, b].map(l => l.text.trim().split("\n")), last = Math.min(x.length, y.length) - 1;
    const same = d => x.slice(d, d + last).join() === y.slice(0, last).join() || y.slice(d, d + last).join() === x.slice(0, last).join();
    assert.ok(last >= 2 && (same(0) || same(1)), a.text + " / " + b.text);
});

test("another account is turned away; switching user ends an open connection", async t => {
    const h = harness(t, { seat: process.getuid() + 1 });
    const other = await h.connect();
    await sleep(200);
    assert.equal(other.closed, true);
    assert.equal(other.text, "");
    h.seat(process.getuid());
    const me = await h.connect();
    await sleep(350);
    assert.match(me.text, /\d/);
    h.seat(process.getuid() + 1);
    await sleep(250);
    assert.equal(me.closed, true);
});

test("nobody left: it stops by itself; what a listener writes changes nothing", async t => {
    const h = harness(t, {});
    const a = await h.connect();
    a.c.write("rate 1\n/etc/shadow\n");
    await sleep(400);
    assert.match(a.text, /^(\d+\n)+$/);
    a.c.destroy();
    assert.equal(await Promise.race([h.done, sleep(3000).then(() => "still running")]), 0);
});

test("a machine without a counter: the connection is closed at once and the service ends", async t => {
    const h = harness(t, { none: true });
    const a = await h.connect();
    assert.equal(await Promise.race([h.done, sleep(3000).then(() => "still running")]), 0);
    await sleep(50);
    assert.equal(a.text, "");
    assert.equal(a.closed, true);
});

test("one account cannot take every place", async t => {
    const h = harness(t, {});
    const all = [];
    for (let i = 0; i < 12; i++) all.push(await h.connect());
    await sleep(300);
    assert.equal(all.filter(x => !x.closed).length, 8);
});

test("the service has no rights: not root, no capability, no network; systemd hands it the open counters", () => {
    const s = unit("service");
    for (const l of ["DynamicUser=yes", "CapabilityBoundingSet=", "NoNewPrivileges=yes", "PrivateNetwork=yes", "ProtectSystem=strict", "ProtectHome=yes", "RestrictAddressFamilies=AF_UNIX",
        "ExecStart=/usr/bin/python3 -I -B /usr/lib/hoangducdt/cpu-power", "OpenFile=/sys/class/powercap/intel-rapl\\x3a0/energy_uj:zone0:read-only,graceful"])
        assert.ok(s.split("\n").includes(l), l);
    assert.doesNotMatch(s, /PrivateUsers=yes/, "the caller's account would read as nobody");
    assert.doesNotMatch(s, /^(?:User=|\[Install\])/m);
    const k = unit("socket");
    assert.match(k, /^ListenStream=\/run\/hoangducdt-cpu-power\.sock$/m);
    assert.match(k, /^WantedBy=sockets\.target$/m);
    const v = spawnSync("systemd-analyze", ["--version"]);
    if (v.status === 0) {
        const r = spawnSync("systemd-analyze", ["security", "--offline=yes", "--threshold=20", path.join(root, "packages/cpu-power/hoangducdt-cpu-power.service")], { encoding: "utf8" });
        assert.equal(r.status, 0, r.stdout.split("\n").slice(-3).join("\n") + r.stderr);
        assert.doesNotMatch(r.stdout + r.stderr, /Failed to parse|Unknown/);
    }
});

test("cpu-power.sh: status, install, update and removal", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-cpw-")), sys = path.join(d, "sys"), log = path.join(d, "log");
    fs.mkdirSync(path.join(d, "bin"));
    fs.writeFileSync(path.join(d, "bin/systemctl"), '#!/bin/sh\necho "$*" >> "' + log + '"\n[ ! -e "' + d + '/broken-$1" ]\n', { mode: 0o755 });
    const run = v => spawnSync("bash", [path.join(root, "scripts/cpu-power.sh"), v], { encoding: "utf8", env: { PATH: path.join(d, "bin") + ":" + process.env.PATH, SELL_SYSROOT: sys } });
    assert.equal(run("status").stdout.trim(), "none");
    const zone = path.join(sys, "sys/class/powercap/intel-rapl:0");
    fs.mkdirSync(zone, { recursive: true });
    fs.writeFileSync(path.join(zone, "energy_uj"), "1\n", { mode: 0o400 });
    fs.writeFileSync(path.join(zone, "name"), "psys\n");
    assert.equal(run("status").stdout.trim(), "none", "no zone of a whole CPU");
    fs.writeFileSync(path.join(zone, "name"), "package-0\n");
    assert.equal(run("status").stdout.trim(), "missing");
    assert.equal(run("install").status, 0);
    assert.equal(run("status").stdout.trim(), "ok");
    assert.match(fs.readFileSync(log, "utf8"), /daemon-reload[\s\S]*enable --now hoangducdt-cpu-power\.socket/);
    assert.equal(fs.statSync(path.join(zone, "energy_uj")).mode & 0o777, 0o400, "the counter keeps its permission");
    for (const what of ["is-enabled", "is-active"]) {
        fs.writeFileSync(path.join(d, "broken-" + what), "");
        assert.equal(run("status").stdout.trim(), "broken", what);
        fs.rmSync(path.join(d, "broken-" + what));
    }
    const version = run("version").stdout.trim();
    assert.match(version, /^[0-9a-f]{16}$/);
    const files = run("list").stdout.trim().split("\n");
    assert.equal(files.length, 3);
    fs.appendFileSync(files[0], "\n");
    assert.equal(run("status").stdout.trim(), "old");
    assert.equal(run("remove").status, 0);
    assert.ok(files.every(f => !fs.existsSync(f)));
    assert.ok(!fs.existsSync(path.join(sys, "usr/lib/hoangducdt")), "no empty folder left");
    fs.rmSync(d, { recursive: true });
});
