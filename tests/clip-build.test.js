const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.join(__dirname, "..");

test("clip-build: builds sell-clip from clip/ apart from the other helpers; --uninstall keeps the history", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-clip-build-"));
    const go = path.join(d, "go");
    fs.writeFileSync(go, `#!/bin/sh
[ "$1" = env ] && exit 0
pwd > "${d}/pwd"
while [ $# -gt 0 ]; do [ "$1" = -o ] && { printf '#!/bin/sh\\n' > "$2"; chmod +x "$2"; }; shift; done
`, { mode: 0o755 });
    const home = path.join(d, "home");
    const run = (...a) => spawnSync("bash", [path.join(root, "scripts/clip-build.sh"), ...a], { encoding: "utf8",
        env: { PATH: "/usr/bin:/bin", HOME: home, GO: go, XDG_DATA_HOME: "", XDG_CACHE_HOME: "" } });
    const history = path.join(home, ".local/state/hoangducdt/clip/1.clip");
    try {
        fs.mkdirSync(path.dirname(history), { recursive: true });
        fs.writeFileSync(history, "x");
        assert.equal(run("--check").stdout.trim(), "missing");
        const r = run();
        assert.equal(r.status, 0, r.stdout + r.stderr);
        assert.equal(fs.readFileSync(path.join(d, "pwd"), "utf8").trim(), path.join(root, "clip"));
        assert.ok(fs.existsSync(path.join(home, ".local/bin/sell-clip")));
        assert.equal(run("--check").stdout.trim(), "ok");
        assert.equal(run("--uninstall").status, 0);
        assert.ok(!fs.existsSync(path.join(home, ".local/bin/sell-clip")));
        assert.ok(fs.existsSync(history));
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
