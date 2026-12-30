const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.join(__dirname, "..");

test("get-build: builds sell-get from get/ apart from the other helpers; --uninstall keeps the list", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-get-build-"));
    const go = path.join(d, "go");
    fs.writeFileSync(go, `#!/bin/sh
[ "$1" = env ] && exit 0
pwd > "${d}/pwd"
while [ $# -gt 0 ]; do [ "$1" = -o ] && { printf '#!/bin/sh\\n' > "$2"; chmod +x "$2"; }; shift; done
`, { mode: 0o755 });
    const home = path.join(d, "home");
    const run = (...a) => spawnSync("bash", [path.join(root, "scripts/get-build.sh"), ...a], { encoding: "utf8",
        env: { PATH: "/usr/bin:/bin", HOME: home, GO: go, XDG_DATA_HOME: "", XDG_CACHE_HOME: "" } });
    const history = path.join(home, ".local/state/hoangducdt/get/jobs.json");
    try {
        fs.mkdirSync(path.dirname(history), { recursive: true });
        fs.writeFileSync(history, "x");
        assert.equal(run("--check").stdout.trim(), "missing");
        const r = run();
        assert.equal(r.status, 0, r.stdout + r.stderr);
        assert.equal(fs.readFileSync(path.join(d, "pwd"), "utf8").trim(), path.join(root, "get"));
        assert.ok(fs.existsSync(path.join(home, ".local/bin/sell-get")));
        assert.equal(run("--check").stdout.trim(), "ok");
        assert.equal(run("--uninstall").status, 0);
        assert.ok(!fs.existsSync(path.join(home, ".local/bin/sell-get")));
        assert.ok(fs.existsSync(history));
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("get-build: a change in a file the program embeds asks for a new build", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-get-embed-"));
    try {
        fs.mkdirSync(path.join(d, "scripts"));
        for (const f of ["get-build.sh", "go-build.sh"]) fs.copyFileSync(path.join(root, "scripts", f), path.join(d, "scripts", f));
        fs.cpSync(path.join(root, "get"), path.join(d, "get"), { recursive: true });
        const want = () => spawnSync("bash", [path.join(d, "scripts/get-build.sh"), "--want"], { encoding: "utf8", env: { PATH: "/usr/bin:/bin", HOME: d } }).stdout.trim();
        const before = want();
        assert.match(before, /^[0-9a-f]{64}$/);
        const embedded = spawnSync("grep", ["-rhoP", "(?<=^//go:embed ).*", path.join(d, "get")], { encoding: "utf8" }).stdout.trim().split("\n");
        assert.deepEqual(embedded, ["session.py"]);
        fs.appendFileSync(path.join(d, "get/internal/torrent/session.py"), "\n");
        assert.notEqual(want(), before);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
