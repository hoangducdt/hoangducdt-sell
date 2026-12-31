const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const H = require("../lib/gamehud.js");
const script = path.join(__dirname, "..", "scripts", "fps-layer-build.sh");
const src = path.join(__dirname, "..", "native", "fps-layer", "sell_fps.c");
const probe = spawnSync("sh", ["-c", "printf '#include <vulkan/vk_layer.h>\\n' | cc -E -x c - >/dev/null 2>&1"]);
const noBuild = probe.status !== 0 && "no cc / vulkan-headers";
const noX11 = spawnSync("sh", ["-c", "printf '#include <xcb/present.h>\\n#include <xcb/res.h>\\n' | cc -E -x c - >/dev/null 2>&1"]).status !== 0 && "no cc / libxcb";
const noWayland = spawnSync("sh", ["-c", "command -v wayland-scanner && printf '#include <gbm.h>\\n#include <wayland-client.h>\\n' | cc -E -x c -"]).status !== 0 && "no wayland-scanner / wayland / gbm";
const run = (cwd, args, env) => spawnSync("bash", [script].concat(args),
    { cwd, env: Object.assign({}, process.env, env || {}), encoding: "utf8" });
const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), "sell-fps-"));

test("build: the layer and its manifest, loaded with no variable set, turned off by SELL_FPS_DISABLE", { skip: noBuild }, () => {
    const d = scratch();
    const r = run(d, ["--prefix", "p", "--manifests", "m"], { SELL_FPS_WERROR: "1" });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const man = JSON.parse(fs.readFileSync(path.join(d, "m", "sell_fps.x86_64.json"), "utf8"));
    const L = man.layer;
    assert.equal(L.name, "VK_LAYER_SELL_fps_x86_64");
    const m32 = path.join(d, "m", "sell_fps.x86.json");
    if (fs.existsSync(m32)) {
        const L32 = JSON.parse(fs.readFileSync(m32, "utf8")).layer;
        assert.equal(L32.name, "VK_LAYER_SELL_fps_x86");
        assert.match(L32.library_path, /\/x86\/libsell_fps\.so$/);
    }
    assert.equal(L.type, "GLOBAL");
    assert.equal(L.enable_environment, undefined);
    assert.equal(L.api_version, "1.4.0");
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
    assert.equal(run(d, ["--prefix", "p", "--manifests", "m", "--check"]).stdout.split("\n")[0].trim(), "missing");
    assert.equal(run(d, ["--prefix", "p", "--manifests", "m"]).status, 0);
    const c = run(d, ["--prefix", "p", "--manifests", "m", "--check"]);
    assert.equal(c.stdout.split("\n")[0], "ok");
    assert.equal(c.status, 0);
    fs.writeFileSync(path.join(d, "changed.c"), fs.readFileSync(src, "utf8") + "\n/* changed */\n");
    const s = run(d, ["--prefix", "p", "--manifests", "m", "--check"], { SELL_FPS_SRC: path.join(d, "changed.c") });
    assert.equal(s.stdout.trim(), "stale");
    assert.equal(s.status, 1);
    fs.rmSync(d, { recursive: true });
});

test("no vulkan-headers: says so, exit 3; the readers for OpenGL games are still built", () => {
    const d = scratch();
    fs.writeFileSync(path.join(d, "cc"), '#!/bin/sh\nfor a; do [ "$a" = -E ] && exit 1; done\nwhile [ $# -gt 0 ]; do [ "$1" = -o ] && out=$2; shift; done\necho so > "$out"\n', { mode: 0o755 });
    const r = run(d, ["--prefix", "p", "--manifests", "m"], { CC: path.join(d, "cc") });
    assert.equal(r.status, 3, r.stdout + r.stderr);
    assert.match(r.stdout, /missing vulkan-headers/);
    assert.ok(fs.existsSync(path.join(d, "p", "sell-fps-x11")) && !fs.existsSync(path.join(d, "p", "x86_64")));
    assert.deepEqual(fs.readdirSync(path.join(d, "m")), []);
    const c = H.layerCheck(run(d, ["--prefix", "p", "--manifests", "m", "--check"]).stdout);
    assert.equal(c.state, "missing");
    assert.ok(c.readers.includes("x11"));
    fs.rmSync(d, { recursive: true });
});

test("--uninstall takes the layer, its manifests and the readers away, and nothing of another layer", () => {
    const d = scratch();
    fs.mkdirSync(path.join(d, "p/x86_64"), { recursive: true }); fs.mkdirSync(path.join(d, "m"));
    for (const f of ["p/x86_64/libsell_fps.so", "p/VERSION", "m/sell_fps.x86_64.json", "m/sell_fps.x86.json", "m/steamoverlay_x86_64.json"]) fs.writeFileSync(path.join(d, f), "x");
    for (let i = 0; i < 2; i++) assert.equal(run(d, ["--prefix", "p", "--manifests", "m", "--uninstall"]).status, 0);
    assert.ok(!fs.existsSync(path.join(d, "p")));
    assert.deepEqual(fs.readdirSync(path.join(d, "m")), ["steamoverlay_x86_64.json"]);
    assert.match(fs.readFileSync(path.join(__dirname, "../scripts/install.sh"), "utf8"), /fps-layer-build\.sh" --uninstall/);
    fs.rmSync(d, { recursive: true });
});

test("with SELL_FPS_WERROR a reader that does not compile fails the build", () => {
    const d = scratch();
    fs.writeFileSync(path.join(d, "cc"), '#!/bin/sh\nfor a; do [ "$a" = -E ] && exit 0; [ "$a" = -lxcb ] && { echo "x.c:1: error: unused" >&2; exit 1; }; done\nwhile [ $# -gt 0 ]; do [ "$1" = -o ] && out=$2; shift; done\necho so > "$out"\n', { mode: 0o755 });
    assert.equal(run(d, ["--prefix", "p", "--manifests", "m"], { CC: path.join(d, "cc"), SELL_FPS_WERROR: "1" }).status, 5);
    fs.rmSync(d, { recursive: true });
});

test("the measuring parts are built again whenever the Game HUD is on and they are not whole; each reader runs by itself", () => {
    for (const state of ["stale", "missing", "partial"]) {
        assert.equal(H.shouldBuild({ listen: true, state, tried: false }), true, state);
        assert.equal(H.shouldBuild({ listen: false, state, tried: false }), false);
        assert.equal(H.shouldBuild({ listen: true, state, tried: true }), false);
    }
    assert.equal(H.shouldBuild({ listen: true, state: "ok", tried: false }), false);
    assert.deepEqual(H.layerCheck("partial\nx11\n"), { state: "partial", readers: ["x11"] });
    assert.deepEqual(H.layerCheck("ok\nx11 wayland\n").readers, ["x11", "wayland"]);
    assert.deepEqual(H.layerCheck("missing\n").readers, []);
    const hud = fs.readFileSync(path.join(__dirname, "../services/GameHud.qml"), "utf8");
    assert.match(hud, /onListenChanged: \{[^\n]*if \(listen\) check\.running = true; \}/);
});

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
    const fts = got.trim().split("\n").filter(l => l).map(l => l.split(" ")[5].split(",").map(Number)).flat();
    assert.ok(fts.length > 0, "frames before the pause were sent: " + got.slice(0, 200));
    assert.ok(Math.max(...fts) < 50000, "the pause was sent as a frame: " + Math.max(...fts));
    fs.rmSync(d, { recursive: true });
});

test("wanted: games are measured by themselves, other programs are never touched, the user's list wins", { skip: noBuild }, () => {
    const d = scratch(), exe = path.join(d, "harness"), conf = path.join(d, ".config", "hoangducdt");
    const cc = spawnSync("cc", ["-std=gnu11", "-O1", "-pthread", "-o", exe, path.join(__dirname, "c", "fps_layer_harness.c")], { encoding: "utf8" });
    assert.equal(cc.status, 0, cc.stderr);
    const want = (name, file, env) => {
        const r = spawnSync(exe, ["wanted", name, file], { env: Object.assign({ HOME: d }, env || {}) });
        assert.ok([0, 10, 11].includes(r.status), "harness status " + r.status);
        return { 0: "game", 11: "app", 10: "" }[r.status];
    };
    const lists = (exclude, games) => {
        fs.mkdirSync(conf, { recursive: true });
        fs.writeFileSync(path.join(conf, "fps-layer.exclude"), exclude.join("\n") + "\n");
        fs.writeFileSync(path.join(conf, "fps-layer.games"), games.join("\n") + "\n");
    };
    lists(["firefox", "eldenring.exe"], ["vkquake"]);
    for (const env of [{ SteamGameId: "1" }, { SteamAppId: "1" }, { WINEPREFIX: "/x" }, { WINELOADER: "/x" }, { LUTRIS_GAME_UUID: "u" }, { HEROIC_APP_NAME: "a" }])
        assert.ok(want("Game.exe", "/usr/bin/wine64-preloader", env), JSON.stringify(env));
    assert.ok(!want("Game.exe", "/usr/bin/x", { SteamGameId: "" }), "an empty mark is no mark");
    assert.ok(want("vkquake", "/usr/bin/vkquake"), "an installed app of the Game group");
    assert.equal(want("vkquake", "/usr/bin/vkquake"), "game");
    assert.equal(want("MyGame", d + "/games/MyGame"), "app", "a program file in the home folder: measured, no game sign");
    assert.equal(want("MyGame", "/srv/games/MyGame", { SteamGameId: "1" }), "game");
    for (const f of ["/usr/bin/mpv", "/usr/lib/x/y", "/opt/a/b", "/tmp/.mount_App/x", "/nix/store/x", "/app/bin/x", "/snap/x/y", ""])
        assert.ok(!want("mpv", f), f || "no path");
    assert.ok(!want("firefox", d + "/firefox/firefox"));
    assert.ok(!want("EldenRing.exe", "/usr/bin/wine", { SteamGameId: "1" }), "the exclude list wins, whatever the case");
    assert.ok(!want("Game.exe", "/x/y", { SteamGameId: "1", SELL_FPS: "0" }), "SELL_FPS=0 in a launch option");
    lists(["*"], ["vkquake"]);
    assert.ok(!want("vkquake", "/usr/bin/vkquake"), "the Game HUD is off");
    assert.ok(!want("Game.exe", "/x/y", { SteamGameId: "1" }), "the Game HUD is off");
    fs.rmSync(path.join(d, ".config"), { recursive: true });
    assert.ok(!want("Game.exe", "/x/y", { SteamGameId: "1" }), "Sell never wrote its list: not our session");
    fs.rmSync(d, { recursive: true });
});

test("a program that is not measured refuses the layer, so the Vulkan loader leaves it out", { skip: noBuild }, () => {
    const d = scratch(), exe = path.join(d, "harness"), conf = path.join(d, ".config", "hoangducdt");
    assert.equal(spawnSync("cc", ["-std=gnu11", "-O1", "-pthread", "-o", exe, path.join(__dirname, "c", "fps_layer_harness.c")]).status, 0);
    fs.mkdirSync(conf, { recursive: true });
    fs.writeFileSync(path.join(conf, "fps-layer.exclude"), "");
    assert.equal(spawnSync(exe, ["negotiate"], { env: { HOME: d, SteamGameId: "1" } }).status, 0);
    assert.equal(spawnSync(exe, ["negotiate"], { env: { HOME: d, SteamGameId: "1", SELL_FPS: "0" } }).status, 10);
    fs.rmSync(d, { recursive: true });
});

test("build: no compiler / a compile error are told apart from missing headers, with the compiler's words", () => {
    const d = scratch();
    let r = run(d, ["--prefix", "p", "--manifests", "m"], { CC: path.join(d, "no-such-cc") });
    assert.equal(r.status, 4, r.stdout + r.stderr);
    assert.match(r.stdout, /missing compiler/);
    fs.writeFileSync(path.join(d, "cc"), '#!/bin/sh\nfor a; do [ "$a" = -E ] && exit 0; done\necho "sell_fps.c:1: error: boom" >&2\nexit 1\n', { mode: 0o755 });
    r = run(d, ["--prefix", "p", "--manifests", "m"], { CC: path.join(d, "cc") });
    assert.equal(r.status, 5, r.stdout + r.stderr);
    assert.match(r.stdout, /build failed/);
    assert.match(r.stdout, /error: boom/);
    assert.ok(!fs.existsSync(path.join(d, "m")));
    fs.rmSync(d, { recursive: true });
});

test("layer tables grow; vkGetInstanceProcAddr(NULL) gives global functions only; only good presents count, on every swapchain (C5); no slot → the object is destroyed, out of memory (C6)", { skip: noBuild }, () => {
    const d = scratch(), exe = path.join(d, "harness");
    const cc = spawnSync("cc", ["-std=gnu11", "-O1", "-pthread", "-o", exe, path.join(__dirname, "c", "fps_layer_harness.c")], { encoding: "utf8" });
    assert.equal(cc.status, 0, cc.stderr);
    for (const sc of ["tables", "gipa", "results", "oom"]) {
        const r = spawnSync(exe, [sc], { encoding: "utf8", env: { HOME: d } });
        assert.equal(r.status, 0, sc + ": " + r.stdout);
    }
    fs.rmSync(d, { recursive: true });
});

test("build: no 32-bit this time → the old 32-bit layer and manifest go; --check looks at every manifest", () => {
    const d = scratch();
    fs.writeFileSync(path.join(d, "cc"), '#!/bin/sh\nout=\nfor a; do [ "$a" = -E ] && exit 0; [ "$a" = -m32 ] && exit 1; done\nwhile [ $# -gt 0 ]; do [ "$1" = -o ] && out=$2; shift; done\necho so > "$out"\n', { mode: 0o755 });
    fs.mkdirSync(path.join(d, "p/x86"), { recursive: true }); fs.mkdirSync(path.join(d, "m"));
    fs.writeFileSync(path.join(d, "p/x86/libsell_fps.so"), "old");
    fs.writeFileSync(path.join(d, "m/sell_fps.x86.json"), "{}");
    let r = run(d, ["--prefix", "p", "--manifests", "m"], { CC: path.join(d, "cc") });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /installed: x86_64$/m);
    assert.ok(!fs.existsSync(path.join(d, "m/sell_fps.x86.json")), "old 32-bit manifest removed");
    assert.ok(!fs.existsSync(path.join(d, "p/x86")), "old 32-bit layer removed");
    assert.equal(run(d, ["--prefix", "p", "--manifests", "m", "--check"], { CC: path.join(d, "cc") }).stdout.split("\n")[0].trim(), "ok");
    fs.writeFileSync(path.join(d, "m/sell_fps.x86.json"), "{}");
    r = run(d, ["--prefix", "p", "--manifests", "m", "--check"], { CC: path.join(d, "cc") });
    assert.notEqual(r.status, 0); assert.match(r.stdout, /missing|stale/);
    fs.rmSync(d, { recursive: true });
});

test("the header probe never pipes into the compiler (pipefail + an early exit = a false 'missing headers')", () => {
    const text = fs.readFileSync(script, "utf8");
    assert.doesNotMatch(text, /\|\s*"\$cc"/);
    const d = scratch();
    fs.writeFileSync(path.join(d, "cc"), '#!/bin/sh\nfor a; do [ "$a" = -E ] && { exec 0<&-; exit 0; }; [ "$a" = -m32 ] && exit 1; done\nwhile [ $# -gt 0 ]; do [ "$1" = -o ] && out=$2; shift; done\necho so > "$out"\n', { mode: 0o755 });
    for (let i = 0; i < 5; i++) {
        const r = run(d, ["--prefix", "p", "--manifests", "m"], { CC: path.join(d, "cc") });
        assert.equal(r.status, 0, r.stdout + r.stderr);
    }
    fs.rmSync(d, { recursive: true });
});

test("the outside reader judges a running program by the same rules, reading its own environment", { skip: noX11 }, async () => {
    const { spawn } = require("node:child_process");
    const d = scratch(), exe = path.join(d, "x11"), conf = path.join(d, ".config", "hoangducdt"), game = path.join(d, "My Game");
    const cc = spawnSync("cc", ["-std=gnu11", "-O1", "-Wall", "-Wextra", "-Werror", "-o", exe, path.join(__dirname, "..", "native", "fps-layer", "sell_fps_x11.c"), "-lxcb", "-lxcb-present", "-lxcb-res"], { encoding: "utf8" });
    assert.equal(cc.status, 0, cc.stderr);
    fs.mkdirSync(conf, { recursive: true });
    fs.writeFileSync(path.join(conf, "fps-layer.exclude"), "firefox\n");
    fs.copyFileSync("/usr/bin/sleep", game); fs.chmodSync(game, 0o755);
    const said = async (file, env) => {
        const p = spawn(file, ["30"], { env });
        await new Promise(r => p.on("spawn", r));
        for (let i = 0; i < 100 && fs.readlinkSync("/proc/" + p.pid + "/exe") !== fs.realpathSync(file); i++) await new Promise(r => setTimeout(r, 10));
        const out = spawnSync(exe, ["explain", String(p.pid)], { env: { HOME: d, SteamGameId: "" }, encoding: "utf8" }).stdout.trim();
        p.kill();
        return out;
    };
    assert.equal(await said("/usr/bin/sleep", {}), "not " + process.pid + " sleep");
    assert.equal(await said("/usr/bin/sleep", { A: "1", SteamGameId: "42" }), "game " + process.pid + " sleep");
    assert.equal(await said("/usr/bin/sleep", { SteamGameId: "42", SELL_FPS: "0" }), "not " + process.pid + " sleep");
    assert.equal(await said(game, {}), "app " + process.pid + " My Game");
    assert.equal(spawnSync(exe, [], { env: { HOME: d, DISPLAY: ":987" } }).status, 4, "no X server");
    fs.rmSync(d, { recursive: true });
});

test("the outside reader copes with a program that has just ended", { skip: noX11 }, () => {
    const d = scratch(), exe = path.join(d, "x11");
    assert.equal(spawnSync("cc", ["-std=gnu11", "-O1", "-g", "-fsanitize=address,undefined", "-ftrivial-auto-var-init=pattern", "-o", exe, path.join(__dirname, "..", "native", "fps-layer", "sell_fps_x11.c"), "-lxcb", "-lxcb-present", "-lxcb-res"]).status, 0);
    const r = spawnSync(exe, ["explain", "99999999"], { env: { HOME: d }, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), "not 0");
    fs.rmSync(d, { recursive: true });
});

test("build: the outside reader is installed next to the layer; without the xcb headers the layer still is", { skip: noX11 || noBuild }, () => {
    const d = scratch();
    assert.equal(run(d, ["--prefix", "p", "--manifests", "m"]).status, 0);
    assert.ok(fs.statSync(path.join(d, "p", "sell-fps-x11")).mode & 0o100);
    if (!noWayland) {
        const reader = path.join(d, "p", "sell-fps-wayland"), conf = path.join(d, ".config", "hoangducdt");
        fs.mkdirSync(conf, { recursive: true });
        fs.writeFileSync(path.join(conf, "fps-layer.exclude"), "");
        const tried = (args, env) => spawnSync(reader, args, { env: Object.assign({ HOME: d, WAYLAND_DISPLAY: "none", XDG_RUNTIME_DIR: d }, env || {}), encoding: "utf8" }).status;
        assert.equal(tried([]), 64);
        assert.equal(tried(["5", "99999999", "1"]), 3, "the program has ended");
        assert.equal(tried(["5", "1", "1"]), 3, "an ordinary program is never captured, full screen or not");
        const own = path.join(d, "MyGame"); fs.copyFileSync("/usr/bin/sleep", own); fs.chmodSync(own, 0o755);
        const p = require("node:child_process").spawn(own, ["20"], { stdio: "ignore" });
        for (let i = 0; i < 200 && fs.readlinkSync("/proc/" + p.pid + "/exe") !== fs.realpathSync(own); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
        const env = { SteamGameId: "" };
        assert.equal(tried(["5", String(p.pid), "0"], env), 3, "an unmarked program in a window");
        assert.equal(tried(["5", String(p.pid), "1"], env), 4, "full screen: goes on to the compositor");
        p.kill();
        fs.writeFileSync(path.join(d, "wayland-scanner"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
        assert.equal(run(d, ["--prefix", "p", "--manifests", "m"], { PATH: d + ":" + process.env.PATH }).status, 0);
        assert.ok(!fs.existsSync(reader) && fs.existsSync(path.join(d, "p", "sell-fps-x11")));
        assert.equal(run(d, ["--prefix", "p", "--manifests", "m", "--check"]).stdout.split("\n")[0].trim(), "partial");
    }
    fs.writeFileSync(path.join(d, "cc"), '#!/bin/sh\nfor a; do [ "$a" = -lxcb ] && exit 1; done\nexec cc "$@"\n', { mode: 0o755 });
    assert.equal(run(d, ["--prefix", "p", "--manifests", "m"], { CC: path.join(d, "cc") }).status, 0);
    assert.equal(run(d, ["--prefix", "p", "--manifests", "m", "--check"]).stdout.split("\n")[0].trim(), "partial", "Settings says that OpenGL games are not measured");
    assert.ok(!fs.existsSync(path.join(d, "p", "sell-fps-x11")) && fs.existsSync(path.join(d, "p/x86_64/libsell_fps.so")));
    fs.rmSync(d, { recursive: true });
});
