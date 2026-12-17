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
    // (CI builds with -Werror; users' builds don't: a new compiler's warning must not cost the FPS)
    const r = run(d, ["--prefix", "p", "--manifests", "m"], { SELL_FPS_WERROR: "1" });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const man = JSON.parse(fs.readFileSync(path.join(d, "m", "sell_fps.x86_64.json"), "utf8"));
    const L = man.layer;
    // one name per architecture (review I3): the loader takes the first layer of a name — one name for
    // both would hand 32-bit games the 64-bit library (or the reverse)
    assert.equal(L.name, "VK_LAYER_SELL_fps_x86_64");
    const m32 = path.join(d, "m", "sell_fps.x86.json");
    if (fs.existsSync(m32)) {
        const L32 = JSON.parse(fs.readFileSync(m32, "utf8")).layer;
        assert.equal(L32.name, "VK_LAYER_SELL_fps_x86");
        assert.match(L32.library_path, /\/x86\/libsell_fps\.so$/);
    }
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

// review I1: an app idle for a while (a file manager between scrolls) must not send its idle gap as a
// frame, nor count as presenting: the 2 s warmup starts again after a pause
test("frame clock: a pause starts the 2 s warmup again; the idle gap is never sent as a frametime", { skip: noBuild }, async () => {
    const net = require("node:net");
    const d = scratch(), home = path.join(d, "home"), dir = path.join(home, ".local", "state", "hoangducdt");
    fs.mkdirSync(dir, { recursive: true });
    const exe = path.join(d, "harness");
    const cc = spawnSync("cc", ["-std=gnu11", "-O1", "-pthread", "-o", exe, path.join(__dirname, "c", "fps_layer_harness.c")], { encoding: "utf8" });
    assert.equal(cc.status, 0, cc.stderr);
    let got = "";
    const srv = net.createServer(c => c.on("data", x => got += x)).listen(path.join(dir, "fps.sock"));
    await new Promise(r => srv.on("listening", r));
    const r = await new Promise(res => { const p = require("node:child_process").spawn(exe, ["idle"], { env: { HOME: home } }); p.on("exit", res); });
    assert.equal(r, 0);
    await new Promise(res => setTimeout(res, 100));
    srv.close();
    const fts = got.trim().split("\n").filter(l => l).map(l => l.split(" ")[4].split(",").map(Number)).flat();
    assert.ok(fts.length > 0, "frames before the pause were sent: " + got.slice(0, 200));
    assert.ok(Math.max(...fts) < 50000, "the pause was sent as a frame: " + Math.max(...fts));
    fs.rmSync(d, { recursive: true });
});

// review I4: a build that fails says why, in words Settings can show
test("build: no compiler / a compile error are told apart from missing headers, with the compiler's words", () => {
    const d = scratch();
    let r = run(d, ["--prefix", "p", "--manifests", "m"], { CC: path.join(d, "no-such-cc") });
    assert.equal(r.status, 4, r.stdout + r.stderr);
    assert.match(r.stdout, /missing compiler/);
    // a compiler that finds the header but fails on the source
    fs.writeFileSync(path.join(d, "cc"), '#!/bin/sh\nfor a; do [ "$a" = -E ] && exit 0; done\necho "sell_fps.c:1: error: boom" >&2\nexit 1\n', { mode: 0o755 });
    r = run(d, ["--prefix", "p", "--manifests", "m"], { CC: path.join(d, "cc") });
    assert.equal(r.status, 5, r.stdout + r.stderr);
    assert.match(r.stdout, /build failed/);
    assert.match(r.stdout, /error: boom/);
    assert.ok(!fs.existsSync(path.join(d, "m")));
    fs.rmSync(d, { recursive: true });
});

// 5.73 M1 / M3: the layer keeps every instance and device a game makes (a fixed table of 16 lost the
// rest: their calls then found nothing — a crash), and answers a NULL instance with global functions only
test("layer tables grow; vkGetInstanceProcAddr(NULL) gives global functions only", { skip: noBuild }, () => {
    const d = scratch(), exe = path.join(d, "harness");
    const cc = spawnSync("cc", ["-std=gnu11", "-O1", "-pthread", "-o", exe, path.join(__dirname, "c", "fps_layer_harness.c")], { encoding: "utf8" });
    assert.equal(cc.status, 0, cc.stderr);
    for (const sc of ["tables", "gipa"]) {
        const r = spawnSync(exe, [sc], { encoding: "utf8", env: { HOME: d } });
        assert.equal(r.status, 0, sc + ": " + r.stdout);
    }
    fs.rmSync(d, { recursive: true });
});

// audit 6 R1#L5: a build where `cc -m32` no longer works left the old 32-bit .so + manifest (an old
// layer the loader still loaded into 32-bit games), and --check looked at x86_64 only.
test("build: no 32-bit this time → the old 32-bit layer and manifest go; --check looks at every manifest", () => {
    const d = scratch();
    // a compiler that builds 64-bit only (writes its -o file), fails on -m32
    fs.writeFileSync(path.join(d, "cc"), '#!/bin/sh\nout=\nfor a; do [ "$a" = -E ] && exit 0; [ "$a" = -m32 ] && exit 1; done\nwhile [ $# -gt 0 ]; do [ "$1" = -o ] && out=$2; shift; done\necho so > "$out"\n', { mode: 0o755 });
    fs.mkdirSync(path.join(d, "p/x86"), { recursive: true }); fs.mkdirSync(path.join(d, "m"));
    fs.writeFileSync(path.join(d, "p/x86/libsell_fps.so"), "old");
    fs.writeFileSync(path.join(d, "m/sell_fps.x86.json"), "{}");
    let r = run(d, ["--prefix", "p", "--manifests", "m"], { CC: path.join(d, "cc") });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /installed: x86_64$/m);
    assert.ok(!fs.existsSync(path.join(d, "m/sell_fps.x86.json")), "old 32-bit manifest removed");
    assert.ok(!fs.existsSync(path.join(d, "p/x86")), "old 32-bit layer removed");
    assert.equal(run(d, ["--prefix", "p", "--manifests", "m", "--check"], { CC: path.join(d, "cc") }).stdout.trim(), "ok");
    // a manifest whose library is gone: not ok
    fs.writeFileSync(path.join(d, "m/sell_fps.x86.json"), "{}");
    r = run(d, ["--prefix", "p", "--manifests", "m", "--check"], { CC: path.join(d, "cc") });
    assert.notEqual(r.status, 0); assert.match(r.stdout, /missing|stale/);
    fs.rmSync(d, { recursive: true });
});

// 6.140: the header probe piped printf into the compiler under `set -o pipefail` — a compiler done
// before reading its input (the tests' fake cc, a busy machine) killed printf with SIGPIPE: the build
// said "missing vulkan-headers" (exit 3) once in a while. The input goes in as a here-string instead.
test("the header probe never pipes into the compiler (pipefail + an early exit = a false 'missing headers')", () => {
    const text = fs.readFileSync(script, "utf8");
    assert.doesNotMatch(text, /\|\s*"\$cc"/);
    const d = scratch();
    // a compiler that answers -E at once without reading stdin, slowly enough to be done first
    fs.writeFileSync(path.join(d, "cc"), '#!/bin/sh\nfor a; do [ "$a" = -E ] && { exec 0<&-; exit 0; }; [ "$a" = -m32 ] && exit 1; done\nwhile [ $# -gt 0 ]; do [ "$1" = -o ] && out=$2; shift; done\necho so > "$out"\n', { mode: 0o755 });
    for (let i = 0; i < 5; i++) {
        const r = run(d, ["--prefix", "p", "--manifests", "m"], { CC: path.join(d, "cc") });
        assert.equal(r.status, 0, r.stdout + r.stderr);
    }
    fs.rmSync(d, { recursive: true });
});
