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
    assert.deepEqual(l.map(p => p.pid), [345714, 1705, 3989043, 3988074]);   // top itself left out
    assert.deepEqual(l[0], { pid: 345714, name: "code", cpu: 21.7, mem: 398876 * 1024, state: "S", nice: 0 });
    assert.equal(l[1].mem, 1.5 * 1024 ** 3);
    assert.equal(l[2].name, "Web Content");
    assert.equal(l[2].mem, Math.round(12.3 * 1024 ** 2));
    assert.deepEqual(P.parse(""), []);
});

test("argv: top in the C locale (vi_VN would print 21,7), the user's own processes, sorted by CPU", () => {
    assert.deepEqual(P.topArgv("alice"), ["env", "LC_ALL=C", "top", "-b", "-n", "2", "-d", "1", "-u", "alice", "-o", "%CPU", "-w", "512"]);
});

test("killArgv: only a PID from the list just read (the user's own), never the shell or the session", () => {
    const l = P.parse(TOP);
    assert.deepEqual(P.killArgv(345714, false, l, 3988074), ["kill", "-TERM", "345714"]);
    assert.deepEqual(P.killArgv(345714, true, l, 3988074), ["kill", "-KILL", "345714"]);
    assert.equal(P.killArgv(3988074, false, l, 3988074), null);   // the shell itself
    assert.equal(P.killArgv(1705, false, l, 3988074), null);      // niri: the whole session would go
    assert.equal(P.killArgv(1, false, l, 0), null);               // not in the list
    for (const bad of [-1, 0, 1.5, "345714; rm -rf ~", NaN, "345714"]) assert.equal(P.killArgv(bad, false, l, 0), null, String(bad));
});

test("protectedProc: the compositor, systemd, the session bus", () => {
    for (const n of ["niri", "systemd", "dbus-broker", "dbus-daemon", "dbus-broker-launch"]) assert.equal(P.protectedProc({ name: n }), true, n);
    assert.equal(P.protectedProc({ name: "code" }), false);
});

// 6.64: pause / resume (SIGSTOP / SIGCONT) and renice from a process row's right-click actions
test("parse keeps the state (T = stopped) and the nice value", () => {
  const out = P.parse("    PID USER      PR  NI    VIRT    RES    SHR S  %CPU  %MEM     TIME+ COMMAND\n   4242 me        30  10  100000  20000   1000 T   0.0   0.1   0:01.00 my app\n");
  assert.equal(out[0].state, "T");
  assert.equal(out[0].nice, 10);
});
test("signalArgv: STOP / CONT only, same guards as kill (the list's own, never the session or the shell)", () => {
  const list = [{ pid: 50, name: "foot" }, { pid: 60, name: "niri" }];
  assert.deepEqual(P.signalArgv(50, "STOP", list, 99), ["kill", "-STOP", "50"]);
  assert.deepEqual(P.signalArgv(50, "CONT", list, 99), ["kill", "-CONT", "50"]);
  assert.equal(P.signalArgv(50, "KILL", list, 99), null);
  assert.equal(P.signalArgv(60, "STOP", list, 99), null);          // stopping niri freezes the session
  assert.equal(P.signalArgv(99, "STOP", list.concat([{ pid: 99, name: "qs" }]), 99), null);
  assert.equal(P.signalArgv(70, "STOP", list, 99), null);
});
test("renice: only to a higher nice than now (no root), argv without a shell", () => {
  assert.deepEqual(P.niceChoices(0), [0, 5, 10, 19]);
  assert.deepEqual(P.niceChoices(10), [10, 19]);
  assert.deepEqual(P.niceChoices(-5), [-5, 0, 5, 10, 19]);
  const list = [{ pid: 50, name: "foot", nice: 0 }, { pid: 60, name: "niri", nice: 0 }];
  assert.deepEqual(P.reniceArgv(50, 10, list, 99), ["renice", "-n", "10", "-p", "50"]);
  assert.equal(P.reniceArgv(50, -1, list, 99), null);              // lower than now: refused
  assert.equal(P.reniceArgv(50, 20, list, 99), null);
  assert.equal(P.reniceArgv(60, 10, list, 99), null);
});
test("shown: the busiest n, then every paused one (it uses no CPU, but must stay to be resumed)", () => {
  const all = [{ pid: 1, state: "R" }, { pid: 2, state: "S" }, { pid: 3, state: "S" }, { pid: 4, state: "T" }, { pid: 5, state: "S" }, { pid: 6, state: "T" }];
  assert.deepEqual(P.shown(all, 2).map(p => p.pid), [1, 2, 4, 6]);
  assert.deepEqual(P.shown(all, 10).map(p => p.pid), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(P.shown(null, 8), []);
});

// 6.81: /port and /kill in the launcher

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
    assert.deepEqual(l[1], { pid: 4242, rss: 204800, name: "node", args: "node server.js --port 8080" });
});

test("killTargets: by name (name or command line, case-insensitive), by :port through the socket owners; never the shell itself", () => {
    const ps = P.parsePs(PS), ss = P.parseSs(SS);
    assert.deepEqual(P.killTargets(ps, ss, "FIRE", 0).map(x => x.pid), [5000]);
    assert.deepEqual(P.killTargets(ps, ss, "server.js", 0).map(x => x.pid), [4242]);
    assert.deepEqual(P.killTargets(ps, ss, ":8080", 0).map(x => x.pid), [4242, 4243]);
    assert.deepEqual(P.killTargets(ps, ss, ":631", 0).map(x => x.pid), []);   // not the user's process
    assert.deepEqual(P.killTargets(ps, ss, "node", 4243).map(x => x.pid), [4242]);
    assert.deepEqual(P.killTargets(ps, ss, "systemd", 0), []);   // the session's own: never offered
    assert.deepEqual(P.killTargets(ps, ss, "", 0), []);
    assert.deepEqual(P.killTargets(ps, ss, "  ", 0), []);
});

test("killAllArgv: TERM or KILL to the pids of the list just read only (6.81)", () => {
    const ps = P.parsePs(PS);
    assert.deepEqual(P.killAllArgv([4242, 4243], false, ps, 0), ["kill", "-TERM", "--", "4242", "4243"]);
    assert.deepEqual(P.killAllArgv([5000], true, ps, 0), ["kill", "-KILL", "--", "5000"]);
    assert.deepEqual(P.killAllArgv([5000, 777], false, ps, 0), ["kill", "-TERM", "--", "5000"]);   // 777: not read → dropped
    assert.equal(P.killAllArgv([], false, ps, 0), null);
    assert.equal(P.killAllArgv([0, -1, 1516], false, ps, 0), null);   // 1516: systemd
    assert.equal(P.killAllArgv([5000], false, ps, 5000), null);       // the shell itself
    assert.equal(P.killAllArgv(["12; rm"], false, ps, 0), null);
});

test("memText", () => {
    assert.equal(P.memText(512000), "500 MB");
    assert.equal(P.memText(2097152), "2.0 GB");
    assert.equal(P.memText(800), "800 KB");
});
