const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const script = path.join(__dirname, "..", "scripts", "onedrive-build.sh");

function scratch() {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-od-build-"));
    const bin = path.join(d, "fakebin");
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, "go"), `#!/bin/sh
[ "$1" = env ] && [ "$2" = GOPROXY ] && { echo "$FAKE_GOPROXY"; exit 0; }
echo "go $*" >> "${d}/calls"
echo "proxy GOPROXY=$GOPROXY" >> "${d}/calls"
echo "env GOENV=$GOENV GOFLAGS=$GOFLAGS GOTOOLCHAIN=$GOTOOLCHAIN GOSUMDB=$GOSUMDB GOPRIVATE=$GOPRIVATE GOINSECURE=$GOINSECURE GONOSUMDB=$GONOSUMDB" >> "${d}/calls"
echo "cache GOMODCACHE=$GOMODCACHE GOCACHE=$GOCACHE GOPATH=$GOPATH" >> "${d}/calls"
[ "$FAIL_GO" = 1 ] && { echo "main.go:1: syntax error" >&2; exit 1; }
while [ $# -gt 0 ]; do [ "$1" = -o ] && { printf '#!/bin/sh\\necho sell-onedrive\\n' > "$2"; chmod +x "$2"; }; shift; done
`, { mode: 0o755 });
    fs.writeFileSync(path.join(bin, "nautilus"), "#!/bin/sh\n", { mode: 0o755 });
    fs.writeFileSync(path.join(bin, "systemctl"), `#!/bin/sh\necho "systemctl $*" >> "${d}/calls"\n[ "$2" = is-active ] && [ "$ACTIVE" = 1 ] && exit 0\n[ "$2" = is-active ] && exit 3\n[ "$2" = try-restart ] && [ "$FAIL_RESTART" = 1 ] && exit 1\nexit 0\n`, { mode: 0o755 });
    return d;
}
const env = (d, extra) => Object.assign({ PATH: path.join(d, "fakebin") + ":/usr/bin:/bin", HOME: path.join(d, "home"),
    XDG_DATA_HOME: "", XDG_CONFIG_HOME: "" }, extra || {});
const run = (d, args, extra) => spawnSync("bash", [script].concat(args), { env: env(d, extra), encoding: "utf8" });
const calls = d => { try { return fs.readFileSync(path.join(d, "calls"), "utf8"); } catch { return ""; } };
const h = (d, p) => path.join(d, "home", p);

test("build: go runs with the user's go env off and its code-running / checksum settings cleared", () => {
    const d = scratch();
    const r = run(d, [], { GOFLAGS: "-toolexec=/tmp/evil", GOTOOLCHAIN: "go1.99+auto", GOSUMDB: "off", GOPRIVATE: "*", GOINSECURE: "*", GONOSUMDB: "*" });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(calls(d), /^env GOENV=off GOFLAGS= GOTOOLCHAIN=local GOSUMDB=sum\.golang\.org GOPRIVATE= GOINSECURE= GONOSUMDB=$/m);
    fs.rmSync(d, { recursive: true });
});

test("build: an unsupported folder refused before anything is installed", () => {
    const d = scratch();
    const bindir = path.join(d, "my bin");
    const r = run(d, [], { SELL_ONEDRIVE_BINDIR: bindir });
    assert.equal(r.status, 65, r.stdout + r.stderr);
    assert.ok(!fs.existsSync(path.join(bindir, "sell-onedrive")), "the binary installed all the same");
    assert.doesNotMatch(calls(d), /^go /m);
    fs.rmSync(d, { recursive: true });
});

test("build: binary, Nautilus extension, emblems, the user service mounting the chosen folder; --check missing → ok → stale", () => {
    const d = scratch();
    assert.equal(run(d, ["--check"]).stdout.trim(), "missing");
    const r = run(d, []);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.ok(fs.statSync(h(d, ".local/bin/sell-drive")).mode & 0o100);
    assert.ok(fs.existsSync(h(d, ".local/share/nautilus-python/extensions/sell_drive.py")));
    for (const e of ["online", "available", "pinned", "syncing", "conflict"])
        assert.ok(fs.existsSync(h(d, `.local/share/icons/hicolor/scalable/emblems/sell-drive-${e}.svg`)), e);
    const unit = fs.readFileSync(h(d, ".config/systemd/user/sell-onedrive.service"), "utf8");
    assert.match(unit, /^Type=notify$/m);
    assert.match(unit, new RegExp(`ExecStart=${h(d, ".local/bin/sell-drive").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} --account onedrive mount\n`));
    const google = fs.readFileSync(h(d, ".config/systemd/user/sell-gdrive.service"), "utf8");
    assert.match(google, /ExecStart=.*\/sell-drive --account gdrive mount\n/);
    assert.match(google, /^Description=Google Drive /m);
    assert.match(unit, /WantedBy=default\.target/);
    assert.match(unit, /^RestartPreventExitStatus=2$/m);
    assert.match(unit, /^ExecStopPost=-.*\/sell-drive --account onedrive unmount-stale$/m);
    assert.match(google, /^ExecStopPost=-.*\/sell-drive --account gdrive unmount-stale$/m);
    for (const u of [unit, google]) {
        assert.match(u, /^TimeoutStopFailureMode=abort$/m);
        assert.match(u, /^Environment=GOTRACEBACK=all$/m);
    }
    assert.match(unit, /^StartLimitIntervalSec=300$/m);
    assert.match(unit, /^StartLimitBurst=5$/m);
    assert.match(calls(d), /^go build -modcacherw -trimpath -buildvcs=false -o \S+ \.\/cmd\/sell-drive$/m, "no VCS stamp: an AUR build sits inside the AUR clone's git");
    assert.match(calls(d), /systemctl --user daemon-reload/);
    assert.doesNotMatch(calls(d), /enable/, "building never turns OneDrive on: Settings / install.sh decide");
    assert.equal(run(d, ["--check"]).stdout.trim(), "ok");
    fs.renameSync(h(d, ".config/systemd/user/sell-gdrive.service"), h(d, "g.service"));
    assert.equal(run(d, ["--check"]).stdout.trim(), "stale", "an install from before the second unit is updated, not taken for none (audit 12 R1#5)");
    fs.renameSync(h(d, "g.service"), h(d, ".config/systemd/user/sell-gdrive.service"));
    fs.appendFileSync(h(d, ".local/share/hoangducdt/onedrive/VERSION"), "x");
    assert.equal(run(d, ["--check"]).stdout.trim(), "stale");
    fs.rmSync(d, { recursive: true });
});

test("build while the service runs: restarted on the new binary", () => {
    const d = scratch();
    assert.equal(run(d, [], { ACTIVE: "1" }).status, 0);
    assert.match(calls(d), /systemctl --user try-restart sell-onedrive\.service/);
    assert.match(calls(d), /systemctl --user try-restart sell-gdrive\.service/);
    fs.rmSync(d, { recursive: true });
});

test("no go: 'missing go', exit 4, installs nothing; a build error: exit 5 with the compiler's words", () => {
    const d = scratch();
    let r = run(d, [], { GO: path.join(d, "no-such-go") });
    assert.equal(r.status, 4, r.stdout + r.stderr);
    assert.match(r.stdout, /missing go/);
    assert.ok(!fs.existsSync(h(d, ".local/bin/sell-drive")));
    fs.rmSync(d, { recursive: true });
    const e = scratch();
    r = run(e, [], { FAIL_GO: "1" });
    assert.equal(r.status, 5);
    assert.match(r.stdout, /build failed: .*syntax error/);
    assert.ok(!fs.existsSync(h(e, ".local/bin/sell-drive")));
    fs.rmSync(e, { recursive: true });
});

test("--uninstall: service stopped and disabled, files gone; the sign-in, the database and the cache stay", () => {
    const d = scratch();
    run(d, []);
    fs.mkdirSync(h(d, ".local/state/hoangducdt/onedrive"), { recursive: true });
    fs.writeFileSync(h(d, ".local/state/hoangducdt/onedrive/token.json"), "{}");
    fs.writeFileSync(h(d, ".local/bin/sell-drive"), `#!/bin/sh\necho "sell-drive $*" >> "${h(d, "unbackup.log")}"\n`, { mode: 0o755 });
    const r = run(d, ["--uninstall"]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(fs.readFileSync(h(d, "unbackup.log"), "utf8"), "sell-drive --account onedrive unbackup\nsell-drive --account gdrive unbackup\n");
    assert.match(calls(d), /systemctl --user disable --now sell-onedrive\.service/);
    for (const p of [".local/bin/sell-drive", ".config/systemd/user/sell-onedrive.service", ".config/systemd/user/sell-gdrive.service",
        ".local/share/nautilus-python/extensions/sell_drive.py", ".local/share/icons/hicolor/scalable/emblems/sell-drive-online.svg"])
        assert.ok(!fs.existsSync(h(d, p)), p);
    assert.ok(fs.existsSync(h(d, ".local/state/hoangducdt/onedrive/token.json")));
    assert.equal(run(d, ["--check"]).stdout.trim(), "missing");
    fs.rmSync(d, { recursive: true });
});

test("called by a relative path (cd into the repo): no error, the same version as by its full path", () => {
    const d = scratch();
    const repo = path.join(__dirname, "..");
    const r = spawnSync("bash", ["scripts/onedrive-build.sh"], { cwd: repo, env: env(d), encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, "");
    const v = fs.readFileSync(h(d, ".local/share/hoangducdt/onedrive/VERSION"), "utf8");
    assert.equal(run(d, ["--check"]).stdout.trim(), "ok");
    assert.equal(fs.readFileSync(h(d, ".local/share/hoangducdt/onedrive/VERSION"), "utf8"), v);
    fs.rmSync(d, { recursive: true });
});

test("build: caches of its own under ~/.cache/hoangducdt/go, writable; a failure kept for Settings, gone once built", () => {
    const d = scratch();
    try {
        let r = run(d, [], { FAIL_GO: "1" });
        assert.equal(r.status, 5);
        const err = h(d, ".local/share/hoangducdt/onedrive/build-error");
        assert.match(fs.readFileSync(err, "utf8"), /syntax error/);
        const c = h(d, ".cache/hoangducdt/go");
        assert.match(calls(d), new RegExp(`^cache GOMODCACHE=${c}/mod GOCACHE=${c}/build GOPATH=${c}/path$`, "m"));
        assert.match(calls(d), /^go build -modcacherw /m);
        r = run(d, []);
        assert.equal(r.status, 0, r.stdout + r.stderr);
        assert.ok(!fs.existsSync(err), "the failure stays after a build");
        fs.mkdirSync(path.join(c, "mod"), { recursive: true });
        r = run(d, ["--uninstall"]);
        assert.equal(r.status, 0, r.stdout + r.stderr);
        assert.ok(!fs.existsSync(c), "its caches stay after --uninstall");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("build: --check stays ok when Python leaves byte-code beside the extension", () => {
    const d = scratch();
    const copy = path.join(d, "repo");
    fs.mkdirSync(path.join(copy, "scripts"), { recursive: true });
    fs.copyFileSync(script, path.join(copy, "scripts", "onedrive-build.sh"));
    fs.copyFileSync(path.join(path.dirname(script), "go-build.sh"), path.join(copy, "scripts", "go-build.sh"));
    fs.cpSync(path.join(__dirname, "..", "onedrive"), path.join(copy, "onedrive"), { recursive: true,
        filter: s => !/__pycache__|\.pyc$|\/sell-drive$/.test(s) });
    const runCopy = args => spawnSync("bash", [path.join(copy, "scripts", "onedrive-build.sh")].concat(args), { env: env(d), encoding: "utf8" });
    assert.equal(runCopy([]).status, 0);
    assert.equal(runCopy(["--check"]).stdout.trim(), "ok");
    const pyc = path.join(copy, "onedrive/integrations/nautilus/__pycache__");
    fs.mkdirSync(pyc, { recursive: true });
    fs.writeFileSync(path.join(pyc, "sell_drive.cpython-314.pyc"), "bytecode");
    assert.equal(runCopy(["--check"]).stdout.trim(), "ok");
    fs.appendFileSync(path.join(copy, "onedrive/integrations/nautilus/sell_drive.py"), "\n# x\n");
    assert.equal(runCopy(["--check"]).stdout.trim(), "stale");
    fs.rmSync(d, { recursive: true });
});

test("build: a GOPROXY set with go env -w is used; GOFLAGS from it is not", () => {
    for (const [given, used] of [["https://goproxy.cn,direct", "https://goproxy.cn,direct"], ["https://a.example|https://b.example", "https://a.example|https://b.example"],
        ["", ""], ["file:///tmp/evil", ""], ["https://x.example;rm -rf /", ""], ["http://plain.example", ""]]) {
        const d = scratch();
        const r = run(d, [], { FAKE_GOPROXY: given, GOFLAGS: "-toolexec=/tmp/evil" });
        assert.equal(r.status, 0, r.stdout + r.stderr);
        assert.match(calls(d), new RegExp("^proxy GOPROXY=" + used.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&") + "$", "m"), given);
        assert.match(calls(d), /^env GOENV=off GOFLAGS= /m);
        fs.rmSync(d, { recursive: true });
    }
});

test("build: one at a time — a second build waits for the lock, and gives up after the wait", () => {
    const d = scratch();
    const dir = h(d, ".local/share/hoangducdt/onedrive");
    fs.mkdirSync(dir, { recursive: true });
    const holder = require("node:child_process").spawn("flock", [path.join(dir, ".build.lock"), "sleep", "3"]);
    try {
        spawnSync("sleep", ["0.3"]);
        const r = run(d, [], { SELL_ONEDRIVE_LOCK_WAIT: "1" });
        assert.equal(r.status, 6, r.stdout + r.stderr);
        assert.doesNotMatch(calls(d), /^go build/m, "built while another build held the lock");
    } finally { holder.kill(); fs.rmSync(d, { recursive: true }); }
    const s = fs.readFileSync(script, "utf8");
    assert.match(s, /flock -w/);
});

test("build while the service runs: a restart that fails is not ok, and the build stays stale", () => {
    const d = scratch();
    const r = run(d, [], { ACTIVE: "1", FAIL_RESTART: "1" });
    assert.notEqual(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stderr, /restart/);
    assert.notEqual(run(d, ["--check"], { ACTIVE: "1" }).stdout.trim(), "ok");
    fs.rmSync(d, { recursive: true });
});

test("a partial install is told from none, updated and removed whole (audit 12 R1#5)", () => {
    for (const left of [".local/bin/sell-onedrive", ".config/systemd/user/sell-onedrive.service"]) {
        const d = scratch();
        fs.mkdirSync(path.dirname(h(d, left)), { recursive: true });
        fs.writeFileSync(h(d, left), "#!/bin/sh\n", { mode: 0o755 });
        assert.equal(run(d, ["--check"]).stdout.trim(), "stale", left);
        assert.equal(run(d, []).status, 0);
        assert.equal(run(d, ["--check"]).stdout.trim(), "ok");
        assert.equal(run(d, ["--uninstall"]).status, 0);
        assert.equal(run(d, ["--check"]).stdout.trim(), "missing", left);
        fs.rmSync(d, { recursive: true });
    }
});

test("a build that cannot start leaves its reason for Settings to offer Reinstall (audit 12 D1#4)", () => {
    const d = scratch(), err = h(d, ".local/share/hoangducdt/onedrive/build-error");
    assert.equal(run(d, [], { SELL_ONEDRIVE_BINDIR: path.join(d, "my bin") }).status, 65);
    assert.match(fs.readFileSync(err, "utf8"), /unsupported path/);
    fs.rmSync(err);
    const { spawn } = require("node:child_process");
    const lock = h(d, ".local/share/hoangducdt/onedrive/.build.lock");
    const holder = spawn("flock", [lock, "sleep", "5"]);
    spawnSync("sleep", ["0.4"]);
    const r = run(d, [], { SELL_ONEDRIVE_LOCK_WAIT: "0" });
    holder.kill();
    assert.equal(r.status, 6, r.stdout + r.stderr);
    assert.match(fs.readFileSync(err, "utf8"), /another build/);
    fs.rmSync(d, { recursive: true });
});

test("Settings' update leaves restarting to the build script, which restarts each running service once (audit 12 R1#18)", () => {
    const qml = fs.readFileSync(path.join(__dirname, "../services/CloudDrive.qml"), "utf8");
    const updater = qml.slice(qml.indexOf("id: updater"), qml.indexOf("property real keepDeletedDays"));
    assert.doesNotMatch(updater, /systemctl/);
    const d = scratch();
    assert.equal(run(d, [], { ACTIVE: "1" }).status, 0);
    assert.equal((calls(d).match(/try-restart/g) || []).length, 2);
    fs.rmSync(d, { recursive: true });
});

test("the binary is sell-drive (it serves Google Drive too); sell-onedrive stays as a link to it for callers of the old name, and an install under the old name is cleaned up", () => {
    const d = scratch();
    const old = { bin: h(d, ".local/bin/sell-onedrive"), ext: h(d, ".local/share/nautilus-python/extensions/sell_onedrive.py"),
        emblem: h(d, ".local/share/icons/hicolor/scalable/emblems/sell-onedrive-online.svg") };
    for (const f of Object.values(old)) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, "#!/bin/sh\n", { mode: 0o755 }); }
    assert.equal(run(d, ["--check"]).stdout.trim(), "stale", "an install under the old name is updated, not taken for none");
    const r = run(d, []);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(calls(d), /^go build .*-o \S+\/sell-drive \.\/cmd\/sell-drive$/m);
    assert.equal(fs.readlinkSync(old.bin), "sell-drive");
    assert.ok(fs.statSync(h(d, ".local/bin/sell-drive")).mode & 0o100);
    assert.ok(!fs.existsSync(old.ext) && !fs.existsSync(old.emblem), "the old extension and emblems are gone");
    assert.ok(fs.existsSync(h(d, ".local/share/nautilus-python/extensions/sell_drive.py")));
    for (const a of ["onedrive", "gdrive"]) {
        const unit = fs.readFileSync(h(d, `.config/systemd/user/sell-${a}.service`), "utf8");
        assert.match(unit, new RegExp(`^ExecStart=${h(d, ".local/bin/sell-drive").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} --account ${a} mount$`, "m"), a);
        assert.match(unit, /^ExecStopPost=-\S+\/sell-drive --account /m, a);
        assert.doesNotMatch(unit, /sell-onedrive --account/, a);
    }
    assert.equal(run(d, ["--check"]).stdout.trim(), "ok");
    assert.equal(run(d, ["--uninstall"]).status, 0);
    assert.throws(() => fs.lstatSync(old.bin), "the old-name link goes with it");
    fs.rmSync(d, { recursive: true });
});

test("build: a prebuilt sell-drive made from these very sources (bin/ of the AUR package) is installed without go; one from other sources is not", () => {
    const d = scratch();
    const want = run(d, ["--want"]);
    assert.equal(want.status, 0, want.stderr);
    assert.match(want.stdout, /^[0-9a-f]{64}\n$/);
    const pre = path.join(d, "pre");
    fs.mkdirSync(pre);
    fs.writeFileSync(path.join(pre, "sell-drive"), "#!/bin/sh\necho packaged\n", { mode: 0o755 });
    fs.writeFileSync(path.join(pre, "sell-drive.version"), want.stdout);
    const r = run(d, [], { GO: path.join(d, "no-go"), SELL_PREBUILT: pre });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(fs.readFileSync(h(d, ".local/bin/sell-drive"), "utf8"), "#!/bin/sh\necho packaged\n");
    assert.equal(fs.readlinkSync(h(d, ".local/bin/sell-onedrive")), "sell-drive");
    assert.ok(fs.existsSync(h(d, ".config/systemd/user/sell-gdrive.service")));
    assert.equal(run(d, ["--check"]).stdout.trim(), "ok");
    fs.rmSync(d, { recursive: true });
    const e = scratch();
    fs.mkdirSync(path.join(e, "pre"));
    fs.writeFileSync(path.join(e, "pre", "sell-drive"), "#!/bin/sh\n", { mode: 0o755 });
    fs.writeFileSync(path.join(e, "pre", "sell-drive.version"), "other\n");
    const stale = run(e, [], { GO: path.join(e, "no-go"), SELL_PREBUILT: path.join(e, "pre") });
    assert.equal(stale.status, 4, stale.stdout + stale.stderr);
    assert.match(stale.stdout, /missing go/);
    fs.rmSync(e, { recursive: true });
});
