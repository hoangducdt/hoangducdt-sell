const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync, spawn } = require("node:child_process");

const script = path.join(__dirname, "..", "scripts", "files-build.sh");

function scratch() {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-files-build-"));
    const bin = path.join(d, "fakebin");
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, "go"), `#!/bin/sh
[ "$1" = env ] && [ "$2" = GOPROXY ] && { echo "$FAKE_GOPROXY"; exit 0; }
echo "go $*" >> "${d}/calls"
echo "arch $GOARCH" >> "${d}/calls"
echo "pwd $(pwd)" >> "${d}/calls"
echo "proxy GOPROXY=$GOPROXY" >> "${d}/calls"
echo "env GOENV=$GOENV GOFLAGS=$GOFLAGS GOTOOLCHAIN=$GOTOOLCHAIN GOSUMDB=$GOSUMDB GOPRIVATE=$GOPRIVATE GOINSECURE=$GOINSECURE GONOSUMDB=$GONOSUMDB CGO_ENABLED=$CGO_ENABLED" >> "${d}/calls"
echo "cache GOMODCACHE=$GOMODCACHE GOCACHE=$GOCACHE GOPATH=$GOPATH" >> "${d}/calls"
[ "$FAIL_GO" = 1 ] && { echo "main.go:1: syntax error" >&2; exit 1; }
while [ $# -gt 0 ]; do [ "$1" = -o ] && { printf '#!/bin/sh\\necho sell-files\\n' > "$2"; chmod +x "$2"; }; shift; done
`, { mode: 0o755 });
    return d;
}
const env = (d, extra) => Object.assign({ PATH: path.join(d, "fakebin") + ":/usr/bin:/bin", HOME: path.join(d, "home"),
    XDG_DATA_HOME: "", XDG_CACHE_HOME: "" }, extra || {});
const run = (d, args, extra) => spawnSync("bash", [script].concat(args), { env: env(d, extra), encoding: "utf8" });
const calls = d => { try { return fs.readFileSync(path.join(d, "calls"), "utf8"); } catch { return ""; } };
const h = (d, p) => path.join(d, "home", p);

test("files-build: --check missing → build → ok; the binary in ~/.local/bin, built from files/ without cgo", () => {
    const d = scratch();
    try {
        assert.equal(run(d, ["--check"]).stdout.trim(), "missing");
        const r = run(d, []);
        assert.equal(r.status, 0, r.stdout + r.stderr);
        assert.ok(fs.statSync(h(d, ".local/bin/sell-files")).mode & 0o100);
        assert.match(calls(d), /^go build -modcacherw -trimpath -buildvcs=false -o \S+ \.$/m);
        assert.match(calls(d), new RegExp(`^pwd ${path.join(__dirname, "..", "files").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "m"));
        assert.match(calls(d), / CGO_ENABLED=0$/m);
        assert.equal(run(d, ["--check"]).stdout.trim(), "ok");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("files-build: go runs with the user's go env off and its code-running / checksum settings cleared", () => {
    const d = scratch();
    try {
        const r = run(d, [], { GOFLAGS: "-toolexec=/tmp/evil", GOTOOLCHAIN: "go1.99+auto", GOSUMDB: "off", GOPRIVATE: "*", GOINSECURE: "*", GONOSUMDB: "*" });
        assert.equal(r.status, 0, r.stdout + r.stderr);
        assert.match(calls(d), /^env GOENV=off GOFLAGS= GOTOOLCHAIN=local GOSUMDB=sum\.golang\.org GOPRIVATE= GOINSECURE= GONOSUMDB= /m);
        const c = h(d, ".cache/hoangducdt/go");
        assert.match(calls(d), new RegExp(`^cache GOMODCACHE=${c}/mod GOCACHE=${c}/build GOPATH=${c}/path$`, "m"));
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("files-build: only an https / direct / off GOPROXY from go env is used", () => {
    for (const [given, used] of [["https://goproxy.cn,direct", "https://goproxy.cn,direct"], ["", ""], ["file:///tmp/evil", ""], ["https://x.example;rm -rf /", ""], ["http://plain.example", ""]]) {
        const d = scratch();
        try {
            assert.equal(run(d, [], { FAKE_GOPROXY: given }).status, 0, given);
            assert.match(calls(d), new RegExp("^proxy GOPROXY=" + used.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&") + "$", "m"), given);
        } finally { fs.rmSync(d, { recursive: true, force: true }); }
    }
});

test("files-build: a failed build is kept for the app and the old binary stays; gone once built", () => {
    const d = scratch();
    try {
        assert.equal(run(d, []).status, 0);
        fs.rmSync(h(d, ".local/share/hoangducdt/files/VERSION"));
        const r = run(d, [], { FAIL_GO: "1" });
        assert.equal(r.status, 5, r.stdout + r.stderr);
        const err = h(d, ".local/share/hoangducdt/files/build-error");
        assert.match(fs.readFileSync(err, "utf8"), /syntax error/);
        assert.ok(fs.existsSync(h(d, ".local/bin/sell-files")), "a failed build removed the working binary");
        assert.equal(run(d, []).status, 0);
        assert.ok(!fs.existsSync(err));
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("files-build: an up-to-date binary is not rebuilt; a changed Go file makes it stale", () => {
    const d = scratch();
    const copy = path.join(d, "repo");
    try {
        fs.mkdirSync(path.join(copy, "scripts"), { recursive: true });
        for (const f of ["files-build.sh", "go-build.sh"]) fs.copyFileSync(path.join(__dirname, "..", "scripts", f), path.join(copy, "scripts", f));
        fs.cpSync(path.join(__dirname, "..", "files"), path.join(copy, "files"), { recursive: true, filter: s => !/\/sell-files$/.test(s) });
        const runCopy = args => spawnSync("bash", [path.join(copy, "scripts", "files-build.sh")].concat(args), { env: env(d), encoding: "utf8" });
        assert.equal(runCopy([]).status, 0);
        const before = calls(d).split("\n").filter(l => l.startsWith("go build")).length;
        assert.equal(runCopy([]).status, 0);
        assert.equal(calls(d).split("\n").filter(l => l.startsWith("go build")).length, before, "rebuilt with nothing changed");
        fs.appendFileSync(path.join(copy, "files", "main.go"), "\n");
        assert.equal(runCopy(["--check"]).stdout.trim(), "stale");
        fs.appendFileSync(path.join(copy, "scripts", "go-build.sh"), "\n");
        assert.equal(runCopy([]).status, 0);
        assert.equal(runCopy(["--check"]).stdout.trim(), "ok");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("files-build: an unsupported folder refused before anything is built", () => {
    const d = scratch();
    try {
        const r = run(d, [], { SELL_FILES_BINDIR: path.join(d, "my bin") });
        assert.equal(r.status, 65, r.stdout + r.stderr);
        assert.doesNotMatch(calls(d), /^go /m);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("files-build: no go → told, exit 4, nothing installed", () => {
    const d = scratch();
    try {
        const r = run(d, [], { GO: "/nonexistent/go" });
        assert.equal(r.status, 4, r.stdout + r.stderr);
        assert.ok(!fs.existsSync(h(d, ".local/bin/sell-files")));
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("files-build: one at a time — a second build gives up after the wait", () => {
    const d = scratch();
    const dir = h(d, ".local/share/hoangducdt/files");
    fs.mkdirSync(dir, { recursive: true });
    const holder = spawn("flock", [path.join(dir, ".build.lock"), "sleep", "3"]);
    try {
        spawnSync("sleep", ["0.3"]);
        const r = run(d, [], { SELL_FILES_LOCK_WAIT: "1" });
        assert.equal(r.status, 6, r.stdout + r.stderr);
        assert.doesNotMatch(calls(d), /^go build/m);
    } finally { holder.kill(); fs.rmSync(d, { recursive: true, force: true }); }
});

test("files-build --uninstall: binary, version and failure go; the shared Go cache stays for the drives", () => {
    const d = scratch();
    try {
        assert.equal(run(d, []).status, 0);
        fs.mkdirSync(h(d, ".cache/hoangducdt/go/mod"), { recursive: true });
        const r = run(d, ["--uninstall"]);
        assert.equal(r.status, 0, r.stdout + r.stderr);
        assert.ok(!fs.existsSync(h(d, ".local/bin/sell-files")));
        assert.ok(!fs.existsSync(h(d, ".local/share/hoangducdt/files/VERSION")));
        assert.ok(fs.existsSync(h(d, ".cache/hoangducdt/go/mod")));
        assert.equal(run(d, ["--check"]).stdout.trim(), "missing");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("files-build: an unknown argument is refused", () => {
    const d = scratch();
    try { assert.equal(run(d, ["--frobnicate"]).status, 64); } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("files-build: a packaged binary built from these very sources (bin/ of the AUR package) is installed without go; one from other sources is not", () => {
    const d = scratch();
    try {
        const data = path.join(d, "data");
        assert.equal(run(d, [], { XDG_DATA_HOME: data }).status, 0);
        const version = fs.readFileSync(path.join(data, "hoangducdt/files/VERSION"), "utf8").trim();
        const pre = path.join(d, "pre");
        fs.mkdirSync(pre);
        fs.writeFileSync(path.join(pre, "sell-files"), "#!/bin/sh\necho packaged\n", { mode: 0o755 });
        fs.writeFileSync(path.join(pre, "sell-files.version"), version + "\n");
        const home2 = { HOME: path.join(d, "home2"), XDG_DATA_HOME: path.join(d, "data2"), GO: path.join(d, "no-go"), SELL_PREBUILT: pre };
        const r = run(d, [], home2);
        assert.equal(r.status, 0, r.stdout + r.stderr);
        assert.equal(fs.readFileSync(path.join(d, "home2/.local/bin/sell-files"), "utf8"), "#!/bin/sh\necho packaged\n");
        assert.equal(run(d, ["--check"], home2).stdout.trim(), "ok");
        fs.writeFileSync(path.join(pre, "sell-files.version"), "other\n");
        const stale = run(d, [], { ...home2, HOME: path.join(d, "home3"), XDG_DATA_HOME: path.join(d, "data3") });
        assert.equal(stale.status, 4, stale.stdout + stale.stderr);
        assert.match(stale.stdout, /missing go/);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("prebuild.sh: builds sell-files, sell-clip, sell-get, sell-night and sell-drive for the GOARCH asked into one folder, each with the version its build script compares (--want), nothing in the builder's home", () => {
    const d = scratch();
    try {
        const out = path.join(d, "out");
        const r = spawnSync("bash", [path.join(__dirname, "..", "scripts", "prebuild.sh"), out], { env: env(d, { GOARCH: "arm64" }), encoding: "utf8" });
        assert.equal(r.status, 0, r.stdout + r.stderr);
        const repo = path.join(__dirname, "..");
        for (const [n, script] of [["sell-files", "files-build.sh"], ["sell-clip", "clip-build.sh"], ["sell-get", "get-build.sh"], ["sell-night", "night-build.sh"], ["sell-drive", "onedrive-build.sh"]]) {
            assert.ok(fs.statSync(path.join(out, n)).mode & 0o100, n);
            const want = spawnSync("bash", [path.join(repo, "scripts", script), "--want"], { env: env(d), encoding: "utf8" });
            assert.equal(want.status, 0, n + want.stderr);
            assert.match(want.stdout, /^[0-9a-f]{64}\n$/, n);
            assert.equal(fs.readFileSync(path.join(out, n + ".version"), "utf8"), want.stdout, n);
        }
        assert.equal((calls(d).match(/^arch arm64$/mg) || []).length, 5, "every binary built for the GOARCH asked");
        assert.ok(!fs.existsSync(path.join(d, "home")), "nothing written to the builder's home");
        const data = path.join(d, "data");
        assert.equal(run(d, [], { XDG_DATA_HOME: data }).status, 0);
        assert.equal(fs.readFileSync(path.join(out, "sell-files.version"), "utf8"), fs.readFileSync(path.join(data, "hoangducdt/files/VERSION"), "utf8"));
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
