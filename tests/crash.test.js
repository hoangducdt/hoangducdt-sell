const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../lib/crash.js");

const RT = "/run/user/1000";
const env = (o = {}) => Object.entries({ HOME: "/home/u", XDG_RUNTIME_DIR: RT, WAYLAND_DISPLAY: "wayland-1", ...o }).filter(e => e[1] !== null).map(e => e.join("=")).join("\n") + "\n";
const line = (o = {}) => JSON.stringify({ __CURSOR: "x", COREDUMP_PID: "42", COREDUMP_EXE: "/usr/bin/gimp-3.0", COREDUMP_COMM: "gimp-3.0", COREDUMP_SIGNAL_NAME: "SIGSEGV", COREDUMP_CGROUP: "/user.slice/app.scope", COREDUMP_ENVIRON: env(), ...o });
const judge = (o, more) => C.judge(C.parseLine(line(o)), { runtime: RT, ignore: [], ...more });

test("WATCH_SH: follows only this user's core dumps, from now, with the few fields needed", () => {
    assert.match(C.WATCH_SH, /^exec journalctl -f -n0 /);
    assert.match(C.WATCH_SH, /MESSAGE_ID=fc2e22bc6ee647b6b90729ab34a250b1/);
    assert.match(C.WATCH_SH, /COREDUMP_UID="\$\(id -u\)"/);
    assert.match(C.WATCH_SH, /--output-fields=/);
    assert.match(C.WATCH_SH, /--all/, "journalctl prints fields over 4 KB as null without it");
});

test("parseLine: the fields, the environment as text or as bytes; only what is needed is kept", () => {
    const want = { pid: 42, exe: "/usr/bin/gimp-3.0", comm: "gimp-3.0", signal: "SIGSEGV", cgroup: "/user.slice/app.scope", env: { runtime: RT, display: true, steam: "" } };
    assert.deepEqual(C.parseLine(line()), want);
    assert.deepEqual(C.parseLine(line({ COREDUMP_ENVIRON: [...Buffer.from(env())] })), want);
    assert.equal(C.parseLine(line({ COREDUMP_ENVIRON: null })).env, null);
    assert.equal(C.parseLine(line({ COREDUMP_ENVIRON: env({ SteamAppId: "730" }) })).env.steam, "730");
    for (const x of ["", "x", "[]", "null", "{}", line({ COREDUMP_PID: "1; rm" })]) assert.equal(C.parseLine(x), null, x);
});

test("judge: an installed program of this session counts; the key is its file name", () => {
    assert.deepEqual(judge(), { key: "gimp-3.0", pid: 42, signal: "SIGSEGV", lookups: ["gimp-3.0"] });
    assert.deepEqual(judge({ COREDUMP_EXE: "/usr/lib/firefox/firefox-bin (deleted)" }).lookups, ["firefox-bin", "firefox"]);
    assert.equal(judge({ COREDUMP_ENVIRON: null }).key, "gimp-3.0", "no environment recorded: still told");
});

test("judge: nested and headless sessions, their own runtime directory or no display, are left out", () => {
    assert.equal(judge({ COREDUMP_ENVIRON: env({ XDG_RUNTIME_DIR: "/tmp/tmp.X/run" }) }), null);
    assert.equal(judge({ COREDUMP_ENVIRON: env({ XDG_RUNTIME_DIR: RT + "/hoangducdt-nested" }) }), null);
    assert.equal(judge({ COREDUMP_ENVIRON: env({ WAYLAND_DISPLAY: null }) }), null);
    assert.ok(judge({ COREDUMP_ENVIRON: env({ WAYLAND_DISPLAY: null, DISPLAY: ":0" }) }));
    assert.equal(judge({ COREDUMP_ENVIRON: null, COREDUMP_CGROUP: "/user.slice/hoangducdt-nested-1.scope" }), null);
});

test("judge: a program inside a container or a system service is not an app of this session", () => {
    for (const cgroup of ["/system.slice/docker-5574fa70b951.scope", "/machine.slice/libpod-1.scope", "/system.slice/x.service", "/user.slice/user-1000.slice/user@1000.service/user.slice/docker-5574fa70b951.scope", "/docker/5574fa70b951"]) assert.equal(judge({ COREDUMP_CGROUP: cgroup }), null, cgroup);
    assert.ok(judge({ COREDUMP_CGROUP: "/user.slice/user-1000.slice/user@1000.service/app.slice/libpod-1.scope" }), "a desktop app from distrobox");
    assert.ok(judge({ COREDUMP_CGROUP: "" }));
});

test("judge: programs being developed (home, /tmp, other disks), Ctrl+\\ and ignored names stay quiet", () => {
    for (const exe of ["/home/u/src/app/target/debug/app", "/tmp/a.out", "/mnt/x/build/test", ""]) assert.equal(judge({ COREDUMP_EXE: exe }), null, exe);
    for (const exe of ["/opt/google/chrome/chrome", "/app/bin/x", "/tmp/.mount_FreeCAD/usr/bin/freecad", "/home/u/.local/share/Steam/steamapps/common/Game/game"]) assert.ok(judge({ COREDUMP_EXE: exe }), exe);
    assert.equal(judge({ COREDUMP_SIGNAL_NAME: "SIGQUIT" }), null);
    assert.equal(judge({}, { ignore: ["gimp-3.0"] }), null);
});

test("judge: a Steam game is named by its app id, whatever Wine calls the process", () => {
    const g = judge({ COREDUMP_EXE: "/home/u/.steam/steamapps/common/Proton/files/bin/wine64-preloader", COREDUMP_ENVIRON: env({ SteamAppId: "730" }) });
    assert.deepEqual([g.key, g.lookups[0]], ["steam_app_730", "steam_app_730"]);
});

test("groups: a burst is one notice with its count; then quiet for an hour, counting on", () => {
    const j = pid => ({ key: "k", pid, signal: "SIGABRT", lookups: ["k"] });
    let g = {};
    for (let i = 0; i < 8; i++) g = C.add(g, j(i));
    let r = C.flush(g, 1000);
    assert.deepEqual(r.notices.map(n => [n.key, n.pid, n.count]), [["k", 7, 8]]);
    g = C.add(C.add(r.groups, j(20)), j(21));
    r = C.flush(g, 1000 + C.PERIOD - 1);
    assert.deepEqual(r.notices, []);
    r = C.flush(C.add(r.groups, j(22)), 1000 + C.PERIOD);
    assert.deepEqual(r.notices.map(n => [n.pid, n.count]), [[22, 3]]);
    assert.deepEqual(C.flush(r.groups, 1000 + 9 * C.PERIOD).notices, []);
});

test("infoArgv: the newest dump of that pid, in a pager that stays open", () => {
    assert.deepEqual(C.infoArgv(42), ["env", "SYSTEMD_PAGER=less", "SYSTEMD_LESS=RSMK", "coredumpctl", "-1", "info", "42"]);
    assert.equal(C.infoArgv("x"), null);
});

test("ignore list: added once, only plain names", () => {
    assert.deepEqual(C.addIgnore(["a"], "b"), ["a", "b"]);
    assert.deepEqual(C.addIgnore(["a"], "a"), ["a"]);
    assert.deepEqual(C.addIgnore(null, ""), []);
});
