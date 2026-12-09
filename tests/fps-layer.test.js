// native/fps-layer + scripts/fps-layer-build.sh: the Vulkan layer that hands the Game HUD its
// frametimes (5.72.2). Builds into a scratch prefix — never the user's ~/.local.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const script = path.join(__dirname, "..", "scripts", "fps-layer-build.sh");
const src = path.join(__dirname, "..", "native", "fps-layer", "sell_fps.c");
const probe = spawnSync("sh", ["-c", "printf '#include <vulkan/vk_layer.h>\\n' | cc -E -x c - >/dev/null 2>&1"]);
const noBuild = probe.status !== 0 && "no cc / vulkan-headers";
// paths as arguments relative to cwd (CodeQL js/shell-command-injection-from-environment)
const run = (cwd, args, env) => spawnSync("bash", [script].concat(args),
    { cwd, env: Object.assign({}, process.env, env || {}), encoding: "utf8" });
const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), "sell-fps-"));

test("build: the layer and its manifest, enabled only by SELL_FPS=1", { skip: noBuild }, () => {
    const d = scratch();
    const r = run(d, ["--prefix", "p", "--manifests", "m"]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const man = JSON.parse(fs.readFileSync(path.join(d, "m", "sell_fps.x86_64.json"), "utf8"));
    const L = man.layer;
    assert.equal(L.name, "VK_LAYER_SELL_fps");
    assert.equal(L.type, "GLOBAL");
    assert.deepEqual(L.enable_environment, { SELL_FPS: "1" });
    assert.deepEqual(L.disable_environment, { SELL_FPS_DISABLE: "1" });
    assert.ok(path.isAbsolute(L.library_path) && fs.existsSync(L.library_path), L.library_path);
    const nm = spawnSync("nm", ["-D", "--defined-only", L.library_path], { encoding: "utf8" }).stdout;
    for (const f of ["vkNegotiateLoaderLayerInterfaceVersion", "vkGetInstanceProcAddr", "vkGetDeviceProcAddr"])
        assert.match(nm, new RegExp("\\b" + f + "\\b"), f);
    assert.doesNotMatch(nm, /\bsend_line\b|\bdev_find\b/, "internal symbols stay hidden");
    fs.rmSync(d, { recursive: true });
});

test("--check: ok after a build, stale when the source changed, missing when never built", { skip: noBuild }, () => {
    const d = scratch();
    assert.equal(run(d, ["--prefix", "p", "--manifests", "m", "--check"]).stdout.trim(), "missing");
    assert.equal(run(d, ["--prefix", "p", "--manifests", "m"]).status, 0);
    const c = run(d, ["--prefix", "p", "--manifests", "m", "--check"]);
    assert.equal(c.stdout.trim(), "ok");
    assert.equal(c.status, 0);
    fs.writeFileSync(path.join(d, "changed.c"), fs.readFileSync(src, "utf8") + "\n/* changed */\n");
    const s = run(d, ["--prefix", "p", "--manifests", "m", "--check"], { SELL_FPS_SRC: path.join(d, "changed.c") });
    assert.equal(s.stdout.trim(), "stale");
    assert.equal(s.status, 1);
    fs.rmSync(d, { recursive: true });
});

test("no vulkan-headers: says so, exit 3, installs nothing", () => {
    const d = scratch();
    // a compiler that cannot find the header
    fs.writeFileSync(path.join(d, "cc"), "#!/bin/sh\necho 'fatal error: vulkan/vk_layer.h: No such file' >&2\nexit 1\n", { mode: 0o755 });
    const r = run(d, ["--prefix", "p", "--manifests", "m"], { CC: path.join(d, "cc") });
    assert.equal(r.status, 3, r.stdout + r.stderr);
    assert.match(r.stdout, /missing vulkan-headers/);
    assert.ok(!fs.existsSync(path.join(d, "p")) && !fs.existsSync(path.join(d, "m")));
    fs.rmSync(d, { recursive: true });
});
