// audit 4 R3#L3 / R5#P5: the nested niri (scripts/dev-nested.sh) left the real session alone only in
// part — a lock flag from an earlier run opened it locked, its portals used the real runtime dir (the
// real document portal failed), and every run left ~8 D-Bus-started processes behind. Checked on a
// real session (2026-12-05); kept here so the three guards stay.
const test = require("node:test");
const assert = require("node:assert/strict");
const s = require("node:fs").readFileSync(require("node:path").join(__dirname, "../scripts/dev-nested.sh"), "utf8");

test("dev-nested: one systemd scope (--stop ends everything), the lock flag cleared, D-Bus on the private runtime dir", () => {
    assert.match(s, /systemd-run --user --scope [^\n]*--unit="\$UNIT"/);
    assert.match(s, /--stop\) *\]?|"\$\{1:-\}" = --stop/);
    assert.match(s, /rm -f -- "\$R\/hoangducdt-locked"/);
    assert.match(s, /XDG_RUNTIME_DIR="\$R" WAYLAND_DISPLAY="\$rt\/[^"]*" \\\n\s*XDG_CONFIG_HOME="\$D\/config"[^\n]*\\\n\s*dbus-run-session/);
});

// 2026-12-18: the private config dir was given to niri only — dconf-service, started by the nested bus,
// wrote the nested shell's gsettings (icon / cursor themes) into the REAL ~/.config/dconf
test("dev-nested: the nested D-Bus (dconf-service) gets the private XDG_CONFIG_HOME too", () => {
    const line = s.slice(s.indexOf("rc=0\nXDG_RUNTIME_DIR"), s.indexOf("|| rc=$?"));
    assert.ok(line.indexOf('XDG_CONFIG_HOME="$D/config"') >= 0 && line.indexOf('XDG_CONFIG_HOME="$D/config"') < line.indexOf("dbus-run-session"), line);
});

// audit 4 R1#L7: one matugen failing ended scheme-previews.sh, the others ran on in the background
test("scheme-previews.sh: its matugen jobs are killed when it ends (and the trap can't fail it under set -e)", () => {
    const s = require("node:fs").readFileSync(require("node:path").join(__dirname, "../scripts/scheme-previews.sh"), "utf8");
    assert.match(s, /trap 'kill "\$\{pids\[@\]\}" 2>\/dev\/null \|\| true; rm -rf "\$tmp"' EXIT/);
});

// 2026-12-06: --env left NIRI_SOCKET as it was — `niri msg` after eval reached the REAL session's niri
// (a test shell got spawned into it). It now names the nested niri's socket, or a path that does not
// exist when the nested niri is not running (niri msg fails instead of driving the real one).
test("dev-nested --env: NIRI_SOCKET is the nested niri's, never the session's", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const rt = fs.mkdtempSync(path.join(os.tmpdir(), "hd-rt-"));
    try {
        const env = { ...process.env, XDG_RUNTIME_DIR: rt, NIRI_SOCKET: "/run/real.sock", SELL_NESTED_DIR: path.join(rt, "d") };
        const run = () => spawnSync("bash", [path.join(__dirname, "../scripts/dev-nested.sh"), "--env"], { encoding: "utf8", env }).stdout;
        let out = run();
        // (its own runtime dir: SELL_NESTED_DIR set — audit 6 R1#M3)
        const R = /XDG_RUNTIME_DIR=(\S+)/.exec(out)[1];
        assert.match(R, /\/hoangducdt-nested-[0-9a-f]{8}$/);
        assert.match(out, /NIRI_SOCKET=\S*hoangducdt-nested-[0-9a-f]{8}\/niri-not-running/, out);
        fs.mkdirSync(R); fs.writeFileSync(path.join(R, "niri.wayland-1.42.sock"), "");
        out = run();
        assert.match(out, /NIRI_SOCKET=\S*hoangducdt-nested-[0-9a-f]{8}\/niri\.wayland-1\.42\.sock/, out);
    } finally { fs.rmSync(rt, { recursive: true, force: true }); }
});

// 2026-12-16: --env left DBUS_SESSION_BUS_ADDRESS as it was — notify-send after eval reached the REAL
// session's notification daemon; now the nested session's own bus (written by start.sh), or a dead path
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

// audit 5 R3#15: `eval "$(dev-nested.sh --env)"` twice put the runtime dir inside itself
// (…/hoangducdt-nested/hoangducdt-nested); R5#5 + R1#7: --stop left the runtime dir (8.6 MB of
// sockets and logs) and the `display` file — the next start's "wait for display" passed at once.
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

// audit 6 R1#M3: SELL_NESTED_DIR gave its own config but the same scope and runtime dir — `--stop` of one
// nested niri stopped another's (two reviewers / sessions at once)
test("dev-nested: another SELL_NESTED_DIR → its own runtime dir and scope; the default keeps its names", () => {
    const { spawnSync } = require("node:child_process"), path = require("node:path");
    const S = path.join(__dirname, "../scripts/dev-nested.sh");
    const env = d => spawnSync("bash", [S, "--env"], { encoding: "utf8", env: { ...process.env, XDG_RUNTIME_DIR: "/run/user/9", ...(d ? { SELL_NESTED_DIR: d } : {}) } }).stdout;
    const rt = out => /XDG_RUNTIME_DIR=(\S+)/.exec(out)[1], unit = out => /SELL_NESTED_UNIT=(\S+)/.exec(out)[1];
    const a = env("/tmp/a-nested"), b = env("/tmp/b-nested"), dflt = env("");
    assert.notEqual(rt(a), rt(b));
    assert.notEqual(unit(a), unit(b));
    assert.equal(rt(dflt), "/run/user/9/hoangducdt-nested");
    assert.equal(unit(dflt), "hoangducdt-nested.scope");
    assert.ok(rt(a).length < 40, "short: a unix socket path has ~108 chars");
    // run again from a shell that ran `eval "$(… --env)"`: the same names
    const again = spawnSync("bash", [S, "--env"], { encoding: "utf8", env: { ...process.env, XDG_RUNTIME_DIR: rt(a), SELL_NESTED_DIR: "/tmp/a-nested" } }).stdout;
    assert.equal(rt(again), rt(a));
});

// 2026-12-17 (6.133.2): the shell's secret-tool calls (AI keys, the clipboard key) on the nested bus
// D-Bus-activated gnome-keyring on the REAL ~/.local/share/keyrings — locked there, so an unlock prompt
// came up and a store would have written the real login keyring. The nested session now starts a
// keyring of its own, unlocked, in its own data folder, before the shell.
test("dev-nested: its own unlocked keyring in the nested data folder, started before the shell", () => {
    const start = s.slice(s.indexOf('cat > "$D/start.sh"'), s.indexOf('chmod +x "$D/start.sh"'));
    const k = start.indexOf("gnome-keyring-daemon --unlock --components=secrets");
    assert.ok(k > 0, "start.sh starts gnome-keyring-daemon --unlock");
    assert.match(start, /XDG_DATA_HOME='\$D\/data' gnome-keyring-daemon --unlock/);
    assert.ok(k < start.indexOf("exec qs"), "before the shell");
});

// audit 10 R3#5: --stop stopped the scope first — gvfsd-fuse gone, its mount answers ENOTCONN and
// `mountpoint -q` says "not a mount point" — so the dead FUSE mount and the runtime dir stayed. A mount is
// read from the mount table, not by touching it.
test("dev-nested --stop unmounts a dead gvfs / doc FUSE mount (read from the mount table)", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const rt = fs.mkdtempSync(path.join(os.tmpdir(), "hd-rt-")), bin = path.join(rt, "bin"), log = path.join(rt, "fuse.log");
    try {
        fs.mkdirSync(bin);
        const fake = (n, body) => { fs.writeFileSync(path.join(bin, n), "#!/bin/sh\n" + body + "\n"); fs.chmodSync(path.join(bin, n), 0o755); };
        fake("systemctl", 'case "$*" in *is-active*) exit 3;; esac; exit 0');
        fake("mountpoint", "exit 1");   // (what a dead FUSE mount answers)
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

// audit 10 R3#9: `--stop` swallowed systemctl's failure and said 0 — a scope it could not stop (another
// user manager, the old nested runtime dir) lived on with its D-Bus and portals; a scope whose folder is
// gone could not be named at all. Checked after the stop; --stop-all ends every nested scope.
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

// audit 11 R4#2 / R5#2: the state copy took ~/.local/state/hoangducdt whole — OneDrive's refresh token, its
// 256 MB database and file contents (30 GB on the machine measured), left behind after --stop
test("dev-nested: the state copy leaves out onedrive/ (token, database, contents), its backups and files over 50 MB", () => {
    const copy = s.slice(s.indexOf('st="${XDG_STATE_HOME'), s.indexOf("ai.json"));
    assert.doesNotMatch(copy, /cp -RL -- "\$st"/);
    assert.match(copy, /--exclude=\.\/onedrive\b/);
    assert.match(copy, /--exclude=\.\/onedrive-backups\b/);
    // audit 6.160.8 R3-H6 / P5-2: nor Google Drive's (its token and database, the own app file's backup, the
    // probe's token)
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

// audit 11 R3#9: the nested shell's pairing agent (services/BtAgent.qml: bluetoothctl, default-agent) took
// over the REAL BlueZ — a pairing on the real machine asked the nested shell. Its bluetoothctl is a fake
// that registers nothing (it reads the agent's commands and logs that it was asked).
test("dev-nested: nested bin fakes bluetoothctl (no agent on the real BlueZ)", () => {
    const fake = /cat > "\$D\/bin\/bluetoothctl" <<'SH'\n([\s\S]*?)\nSH\n/.exec(s);
    assert.ok(fake, "a bluetoothctl in the nested bin");
    assert.doesNotMatch(fake[1], /\/usr\/bin\/bluetoothctl/);
    assert.match(s, /chmod \+x [^\n]*"\$D\/bin\/bluetoothctl"/);
});
// audit 11 R5#3: the nested shell kept the session's QT_IM_MODULE=fcitx with no fcitx5 on the nested bus — a
// focused TextInput woke qs ~100 times a second (2.6 % CPU); compose there
test("dev-nested: start.sh sets QT_IM_MODULE=compose, never fcitx", () => {
    const start = s.slice(s.indexOf('cat > "$D/start.sh"'), s.indexOf('chmod +x "$D/start.sh"'));
    assert.match(start, /QT_IM_MODULE=compose/);
    assert.doesNotMatch(start, /fcitx/);
});

// audit 6.160.8 N7: the nested niri shares the user manager and ~/.local/bin of the real session — Settings'
// "Update" / "Reinstall" there built over the real daemon and restarted the real drives. Its systemctl
// refuses the drives' units; the build refuses to run in it.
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
