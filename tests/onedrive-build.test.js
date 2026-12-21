// 6.159.9: scripts/onedrive-build.sh — builds and installs Sell's OneDrive for this user (no root): the
// binary, the Nautilus extension + emblems, the user service that mounts ~/OneDrive. Runs against a
// scratch HOME with a fake `go` and `systemctl` — never the user's ~/.local or services.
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
    // go build -o OUT …: writes a tiny program at OUT (records the call)
    fs.writeFileSync(path.join(bin, "go"), `#!/bin/sh
[ "$1" = env ] && [ "$2" = GOPROXY ] && { echo "$FAKE_GOPROXY"; exit 0; }
echo "go $*" >> "${d}/calls"
echo "proxy GOPROXY=$GOPROXY" >> "${d}/calls"
echo "env GOENV=$GOENV GOFLAGS=$GOFLAGS GOTOOLCHAIN=$GOTOOLCHAIN GOSUMDB=$GOSUMDB GOPRIVATE=$GOPRIVATE GOINSECURE=$GOINSECURE GONOSUMDB=$GONOSUMDB" >> "${d}/calls"
echo "cache GOMODCACHE=$GOMODCACHE GOCACHE=$GOCACHE GOPATH=$GOPATH" >> "${d}/calls"
[ "$FAIL_GO" = 1 ] && { echo "main.go:1: syntax error" >&2; exit 1; }
while [ $# -gt 0 ]; do [ "$1" = -o ] && { printf '#!/bin/sh\\necho sell-onedrive\\n' > "$2"; chmod +x "$2"; }; shift; done
`, { mode: 0o755 });
    fs.writeFileSync(path.join(bin, "systemctl"), `#!/bin/sh\necho "systemctl $*" >> "${d}/calls"\n[ "$2" = is-active ] && [ "$ACTIVE" = 1 ] && exit 0\n[ "$2" = is-active ] && exit 3\n[ "$2" = try-restart ] && [ "$FAIL_RESTART" = 1 ] && exit 1\nexit 0\n`, { mode: 0o755 });
    return d;
}
const env = (d, extra) => Object.assign({ PATH: path.join(d, "fakebin") + ":/usr/bin:/bin", HOME: path.join(d, "home"),
    XDG_DATA_HOME: "", XDG_CONFIG_HOME: "" }, extra || {});
const run = (d, args, extra) => spawnSync("bash", [script].concat(args), { env: env(d, extra), encoding: "utf8" });
const calls = d => { try { return fs.readFileSync(path.join(d, "calls"), "utf8"); } catch { return ""; } };
const h = (d, p) => path.join(d, "home", p);

// audit 6.159.10 F-R2-01: go build read the user's go env (~/.config/go/env: GOFLAGS=-toolexec=…) and ran
// their programs in the terminal of the install; it builds now with the go env off and those settings cleared
test("build: go runs with the user's go env off and its code-running / checksum settings cleared", () => {
    const d = scratch();
    const r = run(d, [], { GOFLAGS: "-toolexec=/tmp/evil", GOTOOLCHAIN: "go1.99+auto", GOSUMDB: "off", GOPRIVATE: "*", GOINSECURE: "*", GONOSUMDB: "*" });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(calls(d), /^env GOENV=off GOFLAGS= GOTOOLCHAIN=local GOSUMDB=sum\.golang\.org GOPRIVATE= GOINSECURE= GONOSUMDB=$/m);
    fs.rmSync(d, { recursive: true });
});

// audit 6.159.10 F-24: a folder systemd would read differently was refused only after the binary was put there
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
    assert.ok(fs.statSync(h(d, ".local/bin/sell-onedrive")).mode & 0o100);
    assert.ok(fs.existsSync(h(d, ".local/share/nautilus-python/extensions/sell_onedrive.py")));
    for (const e of ["online", "available", "pinned", "syncing", "conflict"])
        assert.ok(fs.existsSync(h(d, `.local/share/icons/hicolor/scalable/emblems/sell-onedrive-${e}.svg`)), e);
    const unit = fs.readFileSync(h(d, ".config/systemd/user/sell-onedrive.service"), "utf8");
    // started only once mounted (sd_notify READY): nothing writes into the bare folder underneath
    assert.match(unit, /^Type=notify$/m);
    // (no folder in the unit: the daemon mounts where Settings says — onedrive.json mountDir)
    assert.match(unit, new RegExp(`ExecStart=${h(d, ".local/bin/sell-onedrive").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} --account onedrive mount\n`));
    const google = fs.readFileSync(h(d, ".config/systemd/user/sell-gdrive.service"), "utf8"); // (6.160.5: the same program)
    assert.match(google, /ExecStart=.*\/sell-onedrive --account gdrive mount\n/);
    assert.match(google, /^Description=Google Drive /m);
    assert.match(unit, /WantedBy=default\.target/);
    // audit 6.159.10 R3-2 / F-21: a cause a restart does not fix (exit 2) is not restarted every 10 s; and a
    // daemon failing again and again stops being started
    assert.match(unit, /^RestartPreventExitStatus=2$/m);
    // audit 6.160.8 N8: a daemon that died after its folder changed left a dead mount at the old one — taken
    // off once it stops, whatever stopped it (the mount it last made, kept in its state)
    assert.match(unit, /^ExecStopPost=-.*\/sell-onedrive --account onedrive unmount-stale$/m);
    assert.match(google, /^ExecStopPost=-.*\/sell-onedrive --account gdrive unmount-stale$/m);
    // a daemon that does not end within the stop timeout is aborted, not killed: the Go runtime then writes
    // every goroutine's stack to the journal — where it hung (2026-12-21: both old daemons SIGKILLed on update)
    for (const u of [unit, google]) {
        assert.match(u, /^TimeoutStopFailureMode=abort$/m);
        assert.match(u, /^Environment=GOTRACEBACK=all$/m);
    }
    assert.match(unit, /^StartLimitIntervalSec=300$/m);
    assert.match(unit, /^StartLimitBurst=5$/m);
    assert.match(calls(d), /go build .*-trimpath/);
    assert.match(calls(d), /systemctl --user daemon-reload/);
    assert.doesNotMatch(calls(d), /enable/, "building never turns OneDrive on: Settings / install.sh decide");
    assert.equal(run(d, ["--check"]).stdout.trim(), "ok");
    // audit 6.160.8 R1-12 / R3-M1: Google Drive's unit gone is "missing" too (a Google-only install was told ok)
    fs.renameSync(h(d, ".config/systemd/user/sell-gdrive.service"), h(d, "g.service"));
    assert.equal(run(d, ["--check"]).stdout.trim(), "missing");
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
    assert.ok(!fs.existsSync(h(d, ".local/bin/sell-onedrive")));
    fs.rmSync(d, { recursive: true });
    const e = scratch();
    r = run(e, [], { FAIL_GO: "1" });
    assert.equal(r.status, 5);
    assert.match(r.stdout, /build failed: .*syntax error/);
    assert.ok(!fs.existsSync(h(e, ".local/bin/sell-onedrive")));
    fs.rmSync(e, { recursive: true });
});

test("--uninstall: service stopped and disabled, files gone; the sign-in, the database and the cache stay", () => {
    const d = scratch();
    run(d, []);
    fs.mkdirSync(h(d, ".local/state/hoangducdt/onedrive"), { recursive: true });
    fs.writeFileSync(h(d, ".local/state/hoangducdt/onedrive/token.json"), "{}");
    // (audit 6.159.10 R3-3: folders backed up into OneDrive point back at their old ones first)
    fs.writeFileSync(h(d, ".local/bin/sell-onedrive"), `#!/bin/sh\necho "sell-onedrive $*" >> "${h(d, "unbackup.log")}"\n`, { mode: 0o755 });
    const r = run(d, ["--uninstall"]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(fs.readFileSync(h(d, "unbackup.log"), "utf8"), "sell-onedrive --account onedrive unbackup\nsell-onedrive --account gdrive unbackup\n");
    assert.match(calls(d), /systemctl --user disable --now sell-onedrive\.service/);
    for (const p of [".local/bin/sell-onedrive", ".config/systemd/user/sell-onedrive.service", ".config/systemd/user/sell-gdrive.service",
        ".local/share/nautilus-python/extensions/sell_onedrive.py", ".local/share/icons/hicolor/scalable/emblems/sell-onedrive-online.svg"])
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

// audit 6.159.10 R3-5: the build left ~/go (356 MB, read-only: rm -rf failed) and ~/.cache/go-build; and when
// it failed Settings showed nothing at all. Its caches are the install's own now (writable, removed with
// it), and a failed build leaves its reason for Settings ("not installed yet — Reinstall").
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

// CI: the nautilus test imports the extension with python3, which writes __pycache__/*.pyc beside it — in
// the sources onedrive-build.sh hashes. Run in parallel, "--check" right after a build said "stale". Only
// what is installed counts: Python's byte-code is never part of it.
test("build: --check stays ok when Python leaves byte-code beside the extension", () => {
    const d = scratch();
    const copy = path.join(d, "repo");
    fs.mkdirSync(path.join(copy, "scripts"), { recursive: true });
    fs.copyFileSync(script, path.join(copy, "scripts", "onedrive-build.sh"));
    fs.cpSync(path.join(__dirname, "..", "onedrive"), path.join(copy, "onedrive"), { recursive: true,
        filter: s => !/__pycache__|\.pyc$|\/sell-onedrive$/.test(s) });
    const runCopy = args => spawnSync("bash", [path.join(copy, "scripts", "onedrive-build.sh")].concat(args), { env: env(d), encoding: "utf8" });
    assert.equal(runCopy([]).status, 0);
    assert.equal(runCopy(["--check"]).stdout.trim(), "ok");
    const pyc = path.join(copy, "onedrive/integrations/nautilus/__pycache__");
    fs.mkdirSync(pyc, { recursive: true });
    fs.writeFileSync(path.join(pyc, "sell_onedrive.cpython-314.pyc"), "bytecode");
    assert.equal(runCopy(["--check"]).stdout.trim(), "ok");
    // a real change to what is installed still counts
    fs.appendFileSync(path.join(copy, "onedrive/integrations/nautilus/sell_onedrive.py"), "\n# x\n");
    assert.equal(runCopy(["--check"]).stdout.trim(), "stale");
    fs.rmSync(d, { recursive: true });
});

// audit 11 R3#7: GOENV=off dropped a GOPROXY set with `go env -w` too — a machine that cannot reach
// proxy.golang.org (behind a firewall) could not build. That one value is taken from the user's go env,
// only as a list of https URLs / direct / off; GOFLAGS and the rest stay cleared.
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

// audit 11 R1#9: "Update" in Settings and install.sh --update could build at the same time over the same
// files — one build at a time (flock); the second waits, and gives up after the wait with exit 6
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

// audit 6.160.8 N5: the running daemon not restarted (try-restart / daemon-reload failing) was hidden by
// "|| true" while VERSION was written: --check said ok, the old daemon ran on. Said now, and left stale.
test("build while the service runs: a restart that fails is not ok, and the build stays stale", () => {
    const d = scratch();
    const r = run(d, [], { ACTIVE: "1", FAIL_RESTART: "1" });
    assert.notEqual(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stderr, /restart/);
    assert.notEqual(run(d, ["--check"], { ACTIVE: "1" }).stdout.trim(), "ok");
    fs.rmSync(d, { recursive: true });
});
