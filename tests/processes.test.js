const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../lib/processes.js");

const TOP = `top - 14:04:28 up 13:31,  1 user,  load average: 0.61, 0.90, 0.73

    PID USER      PR  NI    VIRT    RES    SHR S  %CPU  %MEM     TIME+ COMMAND
 999999 hoangdu+  20   0 1448.4g 398876 122032 S  99.0   1.2   3:53.85 stale-first-sample
top - 14:04:29 up 13:31,  1 user,  load average: 0.61, 0.90, 0.73
Tasks: 524 total, 2 running, 521 sleep, 0 d-sleep, 0 stopped, 1 zombie

    PID USER      PR  NI    VIRT    RES    SHR S  %CPU  %MEM     TIME+ COMMAND
 345714 hoangdu+  20   0 1448.4g 398876 122032 S  21.7   1.2   3:53.85 code
   1705 hoangdu+   8 -12 2402044   1.5g 354536 R   7.9   2.8  82:38.35 niri
3989043 hoangdu+   8 -12 7444816  12.3m 314956 S   4.9   1.3   0:06.40 Web Content
3988074 hoangdu+   8 -12 6640352 780984 274228 S   2.0   2.4   0:08.14 qs
3990973 hoangdu+  16  -4    7884   6072   3912 R   1.0   0.0   0:00.03 top
`;

test("parse: the second sample only (the first has no real CPU figures), RES in bytes, names with spaces", () => {
    const l = P.parse(TOP);
    assert.deepEqual(l.map(p => p.pid), [345714, 1705, 3989043, 3988074]);
    assert.deepEqual(l[0], { pid: 345714, name: "code", cpu: 21.7, mem: 398876 * 1024, shared: 122032 * 1024, state: "S", nice: 0 });
    assert.equal(l[1].mem, 1.5 * 1024 ** 3);
    assert.equal(l[2].name, "Web Content");
    assert.equal(l[2].mem, Math.round(12.3 * 1024 ** 2));
    assert.deepEqual(P.parse(""), []);
});

test("argv: top in the C locale (vi_VN would print 21,7), the user's own processes, sorted by CPU", () => {
    assert.deepEqual(P.topArgv("alice"), ["env", "LC_ALL=C", "top", "-b", "-n", "2", "-d", "1", "-u", "alice", "-o", "%CPU", "-w", "512"]);
});

test("protectedProc: the compositor, systemd, the session bus", () => {
    for (const n of ["niri", "systemd", "dbus-broker", "dbus-daemon", "dbus-broker-launch"]) assert.equal(P.protectedProc({ name: n }), true, n);
    assert.equal(P.protectedProc({ name: "code" }), false);
});

test("parse keeps the state (T = stopped) and the nice value", () => {
  const out = P.parse("    PID USER      PR  NI    VIRT    RES    SHR S  %CPU  %MEM     TIME+ COMMAND\n   4242 me        30  10  100000  20000   1000 T   0.0   0.1   0:01.00 my app\n");
  assert.equal(out[0].state, "T");
  assert.equal(out[0].nice, 10);
});
const guard = (cmd, ...marks) => ["sh", "-c", 'exec python3 -I -c "$@"', "sh", P.GUARD_PY, cmd].concat(marks);
test("signalArgv: STOP / CONT only, same guards as kill (the list's own, never the session or the shell)", () => {
  const list = [{ pid: 50, name: "foot", start: 7 }, { pid: 60, name: "niri", start: 8 }, { pid: 70, name: "late" }];
  assert.deepEqual(P.signalArgv(50, "STOP", list, 99), guard("STOP", "50:7"));
  assert.deepEqual(P.signalArgv(50, "CONT", list, 99), guard("CONT", "50:7"));
  assert.equal(P.signalArgv(50, "KILL", list, 99), null);
  assert.equal(P.signalArgv(60, "STOP", list, 99), null);
  assert.equal(P.signalArgv(99, "STOP", list.concat([{ pid: 99, name: "qs", start: 1 }]), 99), null);
  assert.equal(P.signalArgv(70, "STOP", list, 99), null, "without a start time nobody knows which process it is");
  assert.equal(P.signalArgv(71, "STOP", list, 99), null);
});
test("renice: only to a higher nice than now (no root)", () => {
  assert.deepEqual(P.niceChoices(0), [0, 5, 10, 19]);
  assert.deepEqual(P.niceChoices(10), [10, 19]);
  assert.deepEqual(P.niceChoices(-5), [-5, 0, 5, 10, 19]);
  const list = [{ pid: 50, name: "foot", nice: 0, start: 7 }, { pid: 60, name: "niri", nice: 0, start: 8 }];
  assert.deepEqual(P.reniceArgv(50, 10, list, 99), guard("10", "50:7"));
  assert.equal(P.reniceArgv(50, -1, list, 99), null);
  assert.equal(P.reniceArgv(50, 20, list, 99), null);
  assert.equal(P.reniceArgv(60, 10, list, 99), null);
});
test("a pid that now belongs to another process gets no signal; the one that was meant does", async () => {
  const { spawn, spawnSync } = require("node:child_process");
  const child = spawn("sleep", ["30"]);
  const over = new Promise(done => child.on("exit", (code, signal) => done(signal)));
  const run = start => spawnSync("sh", P.killAllArgv([child.pid], false, [{ pid: child.pid, name: "sleep", start }], 0).slice(1));
  const s = P.stats(require("node:fs").readFileSync(`/proc/${child.pid}/stat`, "utf8"))[child.pid];
  assert.equal(s.parent, process.pid);
  run(s.start - 1);
  await new Promise(r => setTimeout(r, 150));
  assert.equal(child.exitCode === null && child.signalCode === null, true);
  run(s.start);
  assert.equal(await over, "SIGTERM");
});
test("stats: a name with spaces and brackets does not move the fields", () => {
  const rest = "S 12 " + "0 ".repeat(17) + "4567 1 2";
  assert.deepEqual(P.stats(`31 (a) S 1) x) ${rest}\nnoise\n`), { 31: { parent: 12, start: 4567 } });
});
test("shown: the busiest n, then every paused one (it uses no CPU, but must stay to be resumed)", () => {
  const all = [{ pid: 1, state: "R" }, { pid: 2, state: "S" }, { pid: 3, state: "S" }, { pid: 4, state: "T" }, { pid: 5, state: "S" }, { pid: 6, state: "T" }];
  assert.deepEqual(P.shown(all, 2).map(p => p.pid), [1, 2, 4, 6]);
  assert.deepEqual(P.shown(all, 10).map(p => p.pid), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(P.shown(null, 8), []);
});

const SS = [
    'tcp LISTEN 0 4096 127.0.0.1:631 0.0.0.0:* users:(("cupsd",pid=900,fd=7))',
    'tcp LISTEN 0 511 [::]:8080 [::]:* users:(("node",pid=4242,fd=20),("node",pid=4243,fd=20))',
    'tcp LISTEN 0 511 0.0.0.0:8080 0.0.0.0:* users:(("node",pid=4242,fd=19))',
    "udp UNCONN 0 0 127.0.0.53%lo:53 0.0.0.0:*",
    'udp UNCONN 0 0 224.0.0.251:5353 0.0.0.0:* users:(("steamwebhelper",pid=27832,fd=226))',
    "garbage line",
    ""
].join("\n");

test("parseSs: one row per proto + port + pid, sorted by port; owner unknown without a users: field", () => {
    assert.deepEqual(P.parseSs(SS), [
        { proto: "udp", port: 53, addr: "127.0.0.53%lo", pid: 0, name: "" },
        { proto: "tcp", port: 631, addr: "127.0.0.1", pid: 900, name: "cupsd" },
        { proto: "udp", port: 5353, addr: "224.0.0.251", pid: 27832, name: "steamwebhelper" },
        { proto: "tcp", port: 8080, addr: "[::]", pid: 4242, name: "node" },
        { proto: "tcp", port: 8080, addr: "[::]", pid: 4243, name: "node" }
    ]);
});

test("filterPorts: a number matches the port (prefix), a word the process name", () => {
    const l = P.parseSs(SS);
    assert.deepEqual(P.filterPorts(l, "80").map(x => x.pid), [4242, 4243]);
    assert.deepEqual(P.filterPorts(l, ":631").map(x => x.pid), [900]);
    assert.deepEqual(P.filterPorts(l, "steam").map(x => x.port), [5353]);
    assert.equal(P.filterPorts(l, "").length, 5);
});

const PS = [
    ...[1516, 4242, 4243, 5000, 6000].map(p => `${p} (x) S 1 ${"0 ".repeat(17)}${p * 10} 0`), "#ps",
    "   1516  8444 /usr/lib/systemd/systemd --user",
    "   4242 204800 node server.js --port 8080",
    "   4243 102400 node worker.js",
    "   5000 512000 /usr/lib/firefox/firefox",
    "   6000  1000 bash -c sleep",
    "junk"
].join("\n");

test("parsePs: pid, memory (KiB), the program as the name, command line", () => {
    const l = P.parsePs(PS);
    assert.equal(l.length, 5);
    assert.deepEqual(l[1], { pid: 4242, rss: 204800, name: "node", args: "node server.js --port 8080", start: 42420 });
});

test("killTargets: by name (name or command line, case-insensitive), by :port through the socket owners; never the shell itself", () => {
    const ps = P.parsePs(PS), ss = P.parseSs(SS);
    assert.deepEqual(P.killTargets(ps, ss, "FIRE", 0).map(x => x.pid), [5000]);
    assert.deepEqual(P.killTargets(ps, ss, "server.js", 0).map(x => x.pid), [4242]);
    assert.deepEqual(P.killTargets(ps, ss, ":8080", 0).map(x => x.pid), [4242, 4243]);
    assert.deepEqual(P.killTargets(ps, ss, ":631", 0).map(x => x.pid), []);
    assert.deepEqual(P.killTargets(ps, ss, "node", 4243).map(x => x.pid), [4242]);
    assert.deepEqual(P.killTargets(ps, ss, "systemd", 0), []);
    assert.deepEqual(P.killTargets(ps, ss, "", 0), []);
    assert.deepEqual(P.killTargets(ps, ss, "  ", 0), []);
});

test("killAllArgv: TERM or KILL to the pids of the list just read only (6.81)", () => {
    const ps = P.parsePs(PS);
    assert.deepEqual(P.killAllArgv([4242, 4243], false, ps, 0), guard("TERM", "4242:42420", "4243:42430"));
    assert.deepEqual(P.killAllArgv([5000], true, ps, 0), guard("KILL", "5000:50000"));
    assert.deepEqual(P.killAllArgv([5000, 777], false, ps, 0), guard("TERM", "5000:50000"));
    assert.equal(P.killAllArgv([], false, ps, 0), null);
    assert.equal(P.killAllArgv([0, -1, 1516], false, ps, 0), null);
    assert.equal(P.killAllArgv([5000], false, ps, 5000), null);
    assert.equal(P.killAllArgv(["12; rm"], false, ps, 0), null);
});

test("memText", () => {
    assert.equal(P.memText(512000), "500 MB");
    assert.equal(P.memText(2097152), "2.0 GB");
    assert.equal(P.memText(800), "800 KB");
});

const proc = (pid, name, cpu, mem, shared, more) => Object.assign({ pid, name, cpu, mem, shared, state: "S", nice: 0, start: pid * 10 }, more);
const LIST = [proc(10, "systemd", 0, 5, 1), proc(20, "niri", 3, 50, 10), proc(30, "firefox", 5, 500, 200), proc(31, "forkserver", 0, 60, 50), proc(32, "Isolated Web Co", 7, 400, 150),
    proc(40, "kitty", 1, 80, 40), proc(41, "fish", 0, 9, 5), proc(42, "claude", 20, 300, 60), proc(43, "node", 1, 90, 40), proc(50, "claude", 2, 200, 60), proc(60, "qs", 4, 340, 90), proc(61, "mpvpaper", 1, 250, 200)];
const PARENT = { 10: 1, 20: 10, 30: 10, 31: 30, 32: 31, 40: 10, 41: 40, 42: 41, 43: 42, 50: 41, 60: 10, 61: 60 };

test("byApp: two programs that only share a name are two rows, and stopping one leaves the other", () => {
    const l = [proc(111, "python", 1, 10, 0), proc(222, "python", 2, 10, 0), proc(223, "python", 0, 10, 0)], apps = P.byApp(l, { 111: 1, 222: 1, 223: 222 });
    assert.deepEqual(apps.map(a => [a.key, a.twin, a.members.length]), [["app:111", true, 1], ["app:222", true, 2]]);
    assert.deepEqual(P.stopArgv(apps[1], false, l, 0), guard("TERM", "222:2220"));
    assert.deepEqual(P.stopArgv(apps[1], true, l, 0), guard("KILL", "222:2220", "223:2230"));
    assert.deepEqual(apps[1].marks, ["222:2220"]);
    assert.equal(P.byApp([proc(5, "a", 0, 1, 0)], {})[0].twin, false);
});

test("byApp: children follow their app; a session, shell or terminal does not swallow what it started", () => {
    const apps = Object.fromEntries(P.byApp(LIST, PARENT).map(a => [a.name, a]));
    assert.deepEqual(P.byApp(LIST, PARENT).map(a => a.name).sort(), ["claude", "claude", "firefox", "fish", "kitty", "mpvpaper", "niri", "qs", "systemd"]);
    assert.deepEqual(apps.firefox.members.map(p => p.pid), [30, 31, 32]);
    assert.deepEqual(apps.firefox.roots, [30]);
    assert.equal(apps.firefox.cpu, 12);
    assert.equal(apps.firefox.mem, 300 + 10 + 250 + 200, "the shared part once, not three times");
    assert.deepEqual(P.byApp(LIST, PARENT).filter(a => a.name === "claude").map(a => [a.roots, a.members.map(p => p.pid)]), [[[42], [42, 43]], [[50], [50]]], "two terminals, two programs");
    assert.deepEqual(P.byApp([proc(1, "timeout", 0, 1, 0), proc(2, "make", 0, 1, 0)], { 2: 1 }).map(a => a.name), ["timeout", "make"], "a wrapper is not the app");
    assert.equal(P.byApp([proc(1000, "a", 0, 1, 0), proc(1001, "b", 0, 1, 0)], { 1000: 1001, 1001: 1000 }).length, 2, "a loop in the tree does not hang");
});

test("byApp: GPU numbers add up, and stay unknown when no process has one", () => {
    const l = P.withGpu(LIST, { 30: { gpu: 60, vram: 100 }, 32: { gpu: 55, vram: null }, 42: { gpu: null, vram: 7 } });
    const apps = Object.fromEntries(P.byApp(l, PARENT).map(a => [a.name, a]));
    assert.equal(apps.firefox.gpu, 100, "never above the whole card");
    assert.equal(apps.firefox.vram, 100);
    const claude = P.byApp(l, PARENT).find(a => a.pid === 42);
    assert.equal(claude.gpu, null);
    assert.equal(claude.vram, 7);
    assert.deepEqual(P.sorted(P.byApp(l, PARENT), "vram").slice(0, 2).map(a => a.name), ["firefox", "claude"]);
    assert.deepEqual(P.sorted(P.alone(l), "mem").slice(0, 2).map(a => a.pid), [30, 32]);
    assert.equal(P.sorted(P.alone(l), "nonsense")[0].pid, 42);
});

test("stopArgv: an app is asked through its main process, forced through all of them, never the shell or the session", () => {
    const apps = Object.fromEntries(P.byApp(LIST, PARENT).map(a => [a.name, a]));
    assert.deepEqual(P.stopArgv(apps.firefox, false, LIST, 60), guard("TERM", "30:300"));
    assert.deepEqual(P.stopArgv(apps.firefox, true, LIST, 60), guard("KILL", "30:300", "31:310", "32:320"));
    assert.equal(P.stopArgv(apps.qs, true, LIST, 60), null);
    assert.equal(P.stopArgv(apps.niri, true, LIST, 60), null);
    assert.equal(P.stoppable(apps.qs, 60), false);
    assert.equal(P.stoppable(apps.claude, 60), true);
});

test("sample: the real command gives the list, the parents and the GPU part", () => {
    const { execFileSync } = require("node:child_process");
    const argv = P.sampleArgv(require("node:os").userInfo().username, 'echo "#gpu 12.5"; echo x');
    const s = P.sample(execFileSync(argv[0], argv.slice(1), { encoding: "utf8" }));
    const me = s.list.find(p => p.pid === process.pid);
    assert.ok(me && me.mem > 0 && me.shared > 0);
    assert.equal(s.parent[process.pid], process.ppid);
    assert.equal(s.gpu, "#gpu 12.5\nx\n");
    assert.deepEqual(P.sample(""), { list: [], parent: {}, gpu: "" });
});

test("stopArgv: a row handed over by a QML list, whose arrays are not JavaScript arrays, still stops", () => {
    const [app] = P.byApp([proc(30, "firefox", 5, 500, 200), proc(31, "tab", 0, 60, 50)], { 31: 30 });
    const like = a => Object.assign(Object.create({ map: Array.prototype.map, every: Array.prototype.every }), { length: a.length }, a);
    const row = Object.assign({}, app, { roots: like(app.roots) });
    assert.equal(Array.isArray(row.roots), false);
    assert.deepEqual(P.stopArgv(row, false, LIST, 60), guard("TERM", "30:300"));
    assert.deepEqual(P.stopArgv(Object.assign({}, app, { members: like(app.members) }), true, LIST, 60), guard("KILL", "30:300", "31:310"));
});

test("asTree: parent-child order, depth, sibling sort, cycle safe", () => {
    const list = [
        proc(10, "rootA", 2, 100, 10),
        proc(11, "childA1", 8, 50, 5),
        proc(12, "childA2", 1, 200, 5),
        proc(13, "grandA1", 3, 20, 5),
        proc(20, "rootB", 9, 300, 10),
        proc(30, "cycA", 1, 10, 0),
        proc(31, "cycB", 1, 10, 0)
    ];
    const parent = { 10: 1, 11: 10, 12: 10, 13: 11, 20: 1, 30: 31, 31: 30 };
    const tree = P.asTree(list, parent, "cpu");
    assert.deepEqual(tree.map(r => [r.pid, r.depth]), [
        [20, 0], [10, 0], [11, 1], [13, 2], [12, 1], [30, 0], [31, 1]
    ]);
    const byMem = P.asTree(list.slice(0, 5), parent, "mem");
    assert.deepEqual(byMem.map(r => [r.pid, r.depth]), [
        [20, 0], [10, 0], [12, 1], [11, 1], [13, 2]
    ]);
});
