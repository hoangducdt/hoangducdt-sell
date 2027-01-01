const test = require("node:test");
const assert = require("node:assert/strict");
const s = require("node:fs").readFileSync(require("node:path").join(__dirname, "../scripts/dev-nested.sh"), "utf8");

test("dev-nested: one systemd scope (--stop ends everything), the lock flag cleared, D-Bus on the private runtime dir", () => {
    assert.match(s, /systemd-run --user --scope [^\n]*--unit="\$UNIT"/);
    assert.match(s, /--stop\) *\]?|"\$\{1:-\}" = --stop/);
    assert.match(s, /rm -f -- "\$R\/hoangducdt-locked"/);
    assert.match(s, /XDG_RUNTIME_DIR="\$R" WAYLAND_DISPLAY="\$rt\/[^"]*" \\\n\s*XDG_CONFIG_HOME="\$D\/config"[^\n]*\\\n\s*dbus-run-session/);
});

test("dev-nested: the nested D-Bus (dconf-service) gets the private XDG_CONFIG_HOME too", () => {
    const line = s.slice(s.indexOf("rc=0\nXDG_RUNTIME_DIR"), s.indexOf("|| rc=$?"));
    assert.ok(line.indexOf('XDG_CONFIG_HOME="$D/config"') >= 0 && line.indexOf('XDG_CONFIG_HOME="$D/config"') < line.indexOf("dbus-run-session"), line);
});

test("scheme-previews.sh: its matugen jobs are killed when it ends (and the trap can't fail it under set -e)", () => {
    const s = require("node:fs").readFileSync(require("node:path").join(__dirname, "../scripts/scheme-previews.sh"), "utf8");
    assert.match(s, /trap 'kill "\$\{pids\[@\]\}" 2>\/dev\/null \|\| true; rm -rf "\$tmp"' EXIT/);
});

test("dev-nested --env: NIRI_SOCKET is the nested niri's, never the session's", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const rt = fs.mkdtempSync(path.join(os.tmpdir(), "hd-rt-"));
    try {
        const env = { ...process.env, XDG_RUNTIME_DIR: rt, NIRI_SOCKET: "/run/real.sock", SELL_NESTED_DIR: path.join(rt, "d") };
        const run = () => spawnSync("bash", [path.join(__dirname, "../scripts/dev-nested.sh"), "--env"], { encoding: "utf8", env }).stdout;
        let out = run();
        const R = /XDG_RUNTIME_DIR=(\S+)/.exec(out)[1];
        assert.match(R, /\/hoangducdt-nested-[0-9a-f]{8}$/);
        assert.match(out, /NIRI_SOCKET=\S*hoangducdt-nested-[0-9a-f]{8}\/niri-not-running/, out);
        fs.mkdirSync(R); fs.writeFileSync(path.join(R, "niri.wayland-1.42.sock"), "");
        out = run();
        assert.match(out, /NIRI_SOCKET=\S*hoangducdt-nested-[0-9a-f]{8}\/niri\.wayland-1\.42\.sock/, out);
    } finally { fs.rmSync(rt, { recursive: true, force: true }); }
});

test("dev-nested --env: the session bus is the nested one's, never the session's", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const rt = fs.mkdtempSync(path.join(os.tmpdir(), "hd-rt-"));
    try {
        const D = path.join(rt, "d");
        const env = { ...process.env, XDG_RUNTIME_DIR: rt, DBUS_SESSION_BUS_ADDRESS: "unix:path=/run/real-bus", SELL_NESTED_DIR: D };
        const run = () => spawnSync("bash", [path.join(__dirname, "../scripts/dev-nested.sh"), "--env"], { encoding: "utf8", env }).stdout;
        let out = run();
        assert.match(out, /export DBUS_SESSION_BUS_ADDRESS=\S*nested-bus-not-running/, out);
        assert.doesNotMatch(out, /real-bus/);
        fs.mkdirSync(D, { recursive: true }); fs.writeFileSync(path.join(D, "bus"), "unix:path=/tmp/dbus-nested\n");
        out = run();
        assert.match(out, /export DBUS_SESSION_BUS_ADDRESS=unix:path=\/tmp\/dbus-nested/, out);
    } finally { fs.rmSync(rt, { recursive: true, force: true }); }
});

test("dev-nested --env twice gives the same runtime dir; --stop clears display and the runtime dir (audit 5)", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const t = fs.mkdtempSync(path.join(os.tmpdir(), "dn-")), rt = path.join(t, "run"), D = path.join(t, "cache");
    const bin = path.join(t, "bin");
    fs.mkdirSync(rt, { recursive: true }); fs.mkdirSync(D); fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, "systemctl"), "#!/bin/sh\ncase \"$*\" in *is-active*) exit 3;; esac\nexit 0\n", { mode: 0o755 });
    fs.writeFileSync(path.join(D, "display"), "x");
    const run = (env, ...a) => spawnSync("bash", [path.join(__dirname, "..", "scripts/dev-nested.sh"), ...a], { encoding: "utf8", env: { ...process.env, PATH: bin + ":" + process.env.PATH, SELL_NESTED_DIR: D, ...env } });
    try {
        const once = /XDG_RUNTIME_DIR=(\S+)/.exec(run({ XDG_RUNTIME_DIR: rt }, "--env").stdout)[1];
        fs.mkdirSync(once); fs.writeFileSync(path.join(once, "junk.log"), "y");
        const twice = /XDG_RUNTIME_DIR=(\S+)/.exec(run({ XDG_RUNTIME_DIR: once }, "--env").stdout)[1];
        assert.equal(twice, once);
        assert.equal(run({ XDG_RUNTIME_DIR: rt }, "--stop").status, 0);
        assert.ok(!fs.existsSync(path.join(D, "display")), "display file removed");
        assert.ok(!fs.existsSync(once), "runtime dir removed");
    } finally { fs.rmSync(t, { recursive: true, force: true }); }
});

test("readme-shots: a failure half-way stops the nested niri and the recorder (audit 5 R1#7)", () => {
    const s = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "scripts/readme-shots.sh"), "utf8");
    assert.match(s, /trap '\[ "\$ok" = 1 \] \|\| \{ \[ -z "\$\{rec:-\}" \] \|\| kill "\$rec" 2>\/dev\/null; "\$repo\/scripts\/dev-nested\.sh" --stop; \}' EXIT/);
    assert.match(s, /\nok=1\n/);
});

test("dev-nested: another SELL_NESTED_DIR → its own runtime dir and scope; the default keeps its names", () => {
    const { spawnSync } = require("node:child_process"), path = require("node:path");
    const S = path.join(__dirname, "../scripts/dev-nested.sh");
    const outside = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("SELL_NESTED")));
    const env = d => spawnSync("bash", [S, "--env"], { encoding: "utf8", env: { ...outside, XDG_RUNTIME_DIR: "/run/user/9", ...(d ? { SELL_NESTED_DIR: d } : {}) } }).stdout;
    const rt = out => /XDG_RUNTIME_DIR=(\S+)/.exec(out)[1], unit = out => /SELL_NESTED_UNIT=(\S+)/.exec(out)[1];
    const a = env("/tmp/a-nested"), b = env("/tmp/b-nested"), dflt = env("");
    assert.notEqual(rt(a), rt(b));
    assert.notEqual(unit(a), unit(b));
    assert.equal(rt(dflt), "/run/user/9/hoangducdt-nested");
    assert.equal(unit(dflt), "hoangducdt-nested.scope");
    assert.ok(rt(a).length < 40, "short: a unix socket path has ~108 chars");
    const again = spawnSync("bash", [S, "--env"], { encoding: "utf8", env: { ...outside, XDG_RUNTIME_DIR: rt(a), SELL_NESTED_DIR: "/tmp/a-nested" } }).stdout;
    assert.equal(rt(again), rt(a));
});

test("dev-nested: its own unlocked keyring in the nested data folder, started before the shell", () => {
    const start = s.slice(s.indexOf('cat > "$D/start.sh"'), s.indexOf('chmod +x "$D/start.sh"'));
    const k = start.indexOf("gnome-keyring-daemon --unlock --components=secrets");
    assert.ok(k > 0, "start.sh starts gnome-keyring-daemon --unlock");
    assert.match(start, /XDG_DATA_HOME='\$D\/data' gnome-keyring-daemon --unlock/);
    assert.ok(k < start.indexOf("exec qs"), "before the shell");
});

test("dev-nested --stop unmounts a dead gvfs / doc FUSE mount (read from the mount table)", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const rt = fs.mkdtempSync(path.join(os.tmpdir(), "hd-rt-")), bin = path.join(rt, "bin"), log = path.join(rt, "fuse.log");
    try {
        fs.mkdirSync(bin);
        const fake = (n, body) => { fs.writeFileSync(path.join(bin, n), "#!/bin/sh\n" + body + "\n"); fs.chmodSync(path.join(bin, n), 0o755); };
        fake("systemctl", 'case "$*" in *is-active*) exit 3;; esac; exit 0');
        fake("mountpoint", "exit 1");
        fake("fusermount3", `echo "$@" >> ${log}`);
        const env = { ...process.env, PATH: bin + ":" + process.env.PATH, XDG_RUNTIME_DIR: rt, SELL_NESTED_DIR: path.join(rt, "d") };
        const R = /XDG_RUNTIME_DIR=(\S+)/.exec(spawnSync("bash", [path.join(__dirname, "../scripts/dev-nested.sh"), "--env"], { encoding: "utf8", env }).stdout)[1];
        const mounts = path.join(rt, "mounts");
        fs.writeFileSync(mounts, `proc /proc proc rw 0 0\ngvfsd-fuse ${R}/gvfs fuse.gvfsd-fuse rw,nosuid,nodev 0 0\n`);
        const r = spawnSync("bash", [path.join(__dirname, "../scripts/dev-nested.sh"), "--stop"], { encoding: "utf8", env: { ...env, SELL_NESTED_MOUNTS: mounts } });
        assert.equal(r.status, 0, r.stderr);
        assert.equal(fs.readFileSync(log, "utf8").trim(), `-uz ${R}/gvfs`);
    } finally { fs.rmSync(rt, { recursive: true, force: true }); }
});

test("dev-nested --stop exits non-zero when the scope is still active; --stop-all stops every nested scope", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const rt = fs.mkdtempSync(path.join(os.tmpdir(), "hd-rt-")), bin = path.join(rt, "bin"), log = path.join(rt, "sc.log");
    try {
        fs.mkdirSync(bin);
        const sc = active => fs.writeFileSync(path.join(bin, "systemctl"), `#!/bin/sh
echo "$*" >> "${log}"
case "$*" in
  *is-active*) ${active ? "exit 0" : "exit 3"} ;;
  *list-units*) printf 'hoangducdt-nested.scope loaded active running x\\nhoangducdt-nested-22cc7a4c.scope loaded active running y\\n' ;;
esac
exit 0
`, { mode: 0o755 });
        const env = { ...process.env, PATH: bin + ":" + process.env.PATH, XDG_RUNTIME_DIR: rt, SELL_NESTED_DIR: path.join(rt, "d"), SELL_NESTED_MOUNTS: "/dev/null" };
        const run = a => spawnSync("bash", [path.join(__dirname, "../scripts/dev-nested.sh"), a], { encoding: "utf8", env });
        sc(true);
        let r = run("--stop");
        assert.notEqual(r.status, 0, "still active: an error");
        assert.match(r.stderr, /hoangducdt-nested-[0-9a-f]{8}\.scope/);
        sc(false);
        assert.equal(run("--stop").status, 0);
        fs.writeFileSync(log, "");
        r = run("--stop-all");
        assert.equal(r.status, 0, r.stderr);
        const calls = fs.readFileSync(log, "utf8");
        assert.match(calls, /stop hoangducdt-nested\.scope/);
        assert.match(calls, /stop hoangducdt-nested-22cc7a4c\.scope/);
    } finally { fs.rmSync(rt, { recursive: true, force: true }); }
});

test("dev-nested: the state copy leaves out onedrive/ (token, database, contents), its backups and files over 50 MB", () => {
    const copy = s.slice(s.indexOf('st="${XDG_STATE_HOME'), s.indexOf("ai.json"));
    assert.doesNotMatch(copy, /cp -RL -- "\$st"/);
    assert.match(copy, /--exclude=\.\/onedrive\b/);
    assert.match(copy, /--exclude=\.\/onedrive-backups\b/);
    for (const d of ["gdrive", "gdrive-client-backup", "gdrive-probe"])
        assert.ok(copy.includes(`--exclude=./${d} `) || copy.includes(`--exclude=./${d}\n`), d);
    assert.match(copy, /-size \+50M/);
});
test("dev-nested --stop says how much its copy holds; --wipe removes it", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const rt = fs.mkdtempSync(path.join(os.tmpdir(), "hd-rt-")), d = path.join(rt, "d");
    try {
        fs.mkdirSync(path.join(d, "state", "hoangducdt"), { recursive: true });
        fs.writeFileSync(path.join(d, "state", "hoangducdt", "x"), "x".repeat(4096));
        const env = { ...process.env, XDG_RUNTIME_DIR: rt, SELL_NESTED_DIR: d, SELL_NESTED_MOUNTS: "/dev/null" };
        const run = a => spawnSync("bash", [path.join(__dirname, "../scripts/dev-nested.sh"), a], { encoding: "utf8", env });
        const r = run("--stop");
        assert.equal(r.status, 0, r.stderr);
        assert.match(r.stdout, /--wipe/);
        assert.ok(fs.existsSync(d));
        assert.equal(run("--wipe").status, 0);
        assert.ok(!fs.existsSync(d));
    } finally { fs.rmSync(rt, { recursive: true, force: true }); }
});

test("dev-nested: nested bin fakes bluetoothctl (no agent on the real BlueZ)", () => {
    const fake = /cat > "\$D\/bin\/bluetoothctl" <<'SH'\n([\s\S]*?)\nSH\n/.exec(s);
    assert.ok(fake, "a bluetoothctl in the nested bin");
    assert.doesNotMatch(fake[1], /\/usr\/bin\/bluetoothctl/);
    assert.match(s, /chmod \+x [^\n]*"\$D\/bin\/bluetoothctl"/);
});
test("dev-nested: start.sh sets QT_IM_MODULE=compose, never fcitx", () => {
    const start = s.slice(s.indexOf('cat > "$D/start.sh"'), s.indexOf('chmod +x "$D/start.sh"'));
    assert.match(start, /QT_IM_MODULE=compose/);
    assert.doesNotMatch(start, /fcitx/);
});

test("dev-nested: its systemctl leaves the real drives' services alone; no daemon build in it", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const stub = s.slice(s.indexOf("cat > \"$D/bin/systemctl\" <<'SH'\n") + "cat > \"$D/bin/systemctl\" <<'SH'\n".length);
    const body = stub.slice(0, stub.indexOf("\nSH\n"));
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "nested-sc-"));
    try {
        fs.mkdirSync(path.join(d, "bin"));
        fs.writeFileSync(path.join(d, "bin/systemctl"), body + "\n", { mode: 0o755 });
        for (const a of [["--user", "restart", "sell-gdrive.service"], ["--user", "enable", "--now", "sell-onedrive.service"], ["--user", "try-restart", "sell-gdrive.service"]]) {
            const r = spawnSync(path.join(d, "bin/systemctl"), a, { encoding: "utf8" });
            assert.notEqual(r.status, 0, a.join(" "));
        }
        assert.match(fs.readFileSync(path.join(d, "blocked.log"), "utf8"), /sell-gdrive/);
    } finally { fs.rmSync(d, { recursive: true }); }
    assert.match(s, /export [^\n]*SELL_NESTED=1/);
    const r = spawnSync("bash", [path.join(__dirname, "../scripts/onedrive-build.sh")], { encoding: "utf8", env: { ...process.env, SELL_NESTED: "1", HOME: "/nonexistent" } });
    assert.equal(r.status, 8, r.stderr);
});

test("dev-nested: the real Docker and the real account's linger are out of reach (R2#10)", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "nested-dk-"));
    try {
        fs.mkdirSync(path.join(d, "bin"));
        const put = n => { const at = `cat > "$D/bin/${n}" <<'SH'\n`, b = s.slice(s.indexOf(at) + at.length); fs.writeFileSync(path.join(d, "bin", n), b.slice(0, b.indexOf("\nSH\n")).replaceAll("/usr/bin/", "echo real ") + "\n", { mode: 0o755 }); };
        put("systemctl"); put("loginctl");
        const run = (n, ...a) => spawnSync(path.join(d, "bin", n), a, { encoding: "utf8" });
        for (const a of [["systemctl", "stop", "docker.socket", "docker.service"], ["systemctl", "restart", "docker.service"], ["systemctl", "stop", "containerd.service"], ["loginctl", "enable-linger"], ["loginctl", "disable-linger", "me"]]) {
            const r = run(...a);
            assert.deepEqual([r.status, r.stdout], [1, ""], a.join(" "));
        }
        assert.match(run("systemctl", "is-active", "docker.service").stdout, /real systemctl is-active/);
        assert.match(run("loginctl", "show-user", "me").stdout, /real loginctl show-user/);
        assert.equal(fs.readFileSync(path.join(d, "blocked.log"), "utf8").trim().split("\n").length, 5);
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("dev-nested --vinput: asks the nested niri for the whole layout size on every call, so a resized nested window never skews the clicks", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const rt = fs.mkdtempSync(path.join(os.tmpdir(), "hd-rt-"));
    try {
        const D = path.join(rt, "d"), bin = path.join(rt, "bin");
        fs.mkdirSync(D); fs.mkdirSync(bin);
        const outputs = { a: { logical: { x: 0, y: 0, width: 2560, height: 1080 } }, b: { logical: { x: 2560, y: 0, width: 1920, height: 1080 } } };
        fs.writeFileSync(path.join(bin, "niri"), `#!/bin/sh\n[ "$1 $2 $3" = "msg -j outputs" ] || exit 9\ncat <<'J'\n${JSON.stringify(outputs)}\nJ\n`, { mode: 0o755 });
        fs.writeFileSync(path.join(D, "vinput"), "#!/bin/sh\necho \"$*\"\n", { mode: 0o755 });
        const env = { ...process.env, XDG_RUNTIME_DIR: rt, SELL_NESTED_DIR: D, PATH: bin + ":" + process.env.PATH };
        const nested = (...args) => spawnSync("bash", [path.join(__dirname, "../scripts/dev-nested.sh"), ...args], { encoding: "utf8", env });
        assert.equal(nested("--vinput", "m", "1", "2").stdout, "", "no session: no click anywhere");
        const R = /XDG_RUNTIME_DIR=(\S+)/.exec(nested("--env").stdout)[1];
        fs.mkdirSync(R); fs.writeFileSync(path.join(R, "niri.x.sock"), ""); fs.writeFileSync(path.join(D, "display"), "x");
        const r = nested("--vinput", "m", "1", "2");
        assert.equal(r.stdout.trim(), "4480 1080 m 1 2", r.stderr);
    } finally { fs.rmSync(rt, { recursive: true, force: true }); }
});

test("dev-nested: pactl in the nested shell reaches the real sound server, since libpulse refuses a symlinked pulse folder", () => {
    const start = s.slice(s.indexOf('cat > "$D/start.sh"'), s.indexOf('chmod +x "$D/start.sh"'));
    assert.match(start, /PULSE_SERVER='unix:\$rt\/pulse\/native'/);
});
