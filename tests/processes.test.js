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
    assert.deepEqual(l[0], { pid: 345714, name: "code", cpu: 21.7, mem: 398876 * 1024 });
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
