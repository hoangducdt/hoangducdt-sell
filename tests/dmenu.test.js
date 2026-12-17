// 6.12: dmenu mode — scripts/dmenu.sh puts stdin in a private folder, the launcher lists it and
// writes the choice back to that folder's FIFO.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync, spawn } = require("child_process");
const D = require("../lib/dmenu.js");

test("items: one per line, blank lines and a trailing newline dropped, capped", () => {
    assert.deepEqual(D.items("a\n\nb c\n"), ["a", "b c"]);
    assert.deepEqual(D.items("x\r\ny\r\n"), ["x", "y"]);
    assert.equal(D.items(Array.from({ length: 6000 }, (_, i) => "i" + i).join("\n")).length, D.MAX);
    assert.deepEqual(D.items(""), []);
});

test("validDir: only a sell-dmenu.* folder right inside the runtime folder", () => {
    assert.equal(D.validDir("/run/user/1000/sell-dmenu.Ab12Cd", "/run/user/1000"), true);
    assert.equal(D.validDir("/run/user/1000/sell-dmenu.x/../../etc", "/run/user/1000"), false);
    assert.equal(D.validDir("/tmp/sell-dmenu.Ab12Cd", "/run/user/1000"), false);
    assert.equal(D.validDir("/run/user/1000/other", "/run/user/1000"), false);
    assert.equal(D.validDir("", "/run/user/1000"), false);
});

test("pick: Enter on a row → that row; no row matches → the typed text (dmenu's own rule); nothing → cancel", () => {
    assert.equal(D.pick("b", "b"), "b");
    assert.equal(D.pick(undefined, "free text"), "free text");
    assert.equal(D.pick(undefined, ""), "");
});

test("answerArgv: writes the choice to the FIFO, gives up after a while when nobody reads", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sell-dmenu."));
    execFileSync("mkfifo", [path.join(dir, "out")]);
    const reader = spawn("cat", [path.join(dir, "out")]);
    let got = "";
    reader.stdout.on("data", d => { got += d; });
    const argv = D.answerArgv(dir, "a b; $(x)");
    execFileSync(argv[0], argv.slice(1));
    return new Promise(res => reader.on("close", () => { assert.equal(got, "a b; $(x)\n"); fs.rmSync(dir, { recursive: true }); res(); }));
});

test("scripts/dmenu.sh: the list reaches the shell, its answer is printed, the folder removed", () => {
    const run = fs.mkdtempSync(path.join(os.tmpdir(), "sell-run-"));
    const bin = fs.mkdtempSync(path.join(os.tmpdir(), "sell-bin-"));
    // a stand-in `qs`: checks the IPC call, then answers the line after "a" through the FIFO
    fs.writeFileSync(path.join(bin, "qs"), '#!/bin/sh\nfor a; do p="$d"; d="$a"; done\ndir="$p"\n' +
        '[ "$1 $2 $3 $4 $5 $6" = "-c hoangducdt ipc call launcher dmenu" ] || exit 3\n' +
        '[ "$d" = "Chọn" ] || exit 4\n' +
        '(sed -n 2p "$dir/in" > "$dir/out") &\n', { mode: 0o755 });
    const env = Object.assign({}, process.env, { PATH: bin + ":" + process.env.PATH, XDG_RUNTIME_DIR: run });
    const out = execFileSync(path.join(__dirname, "..", "scripts", "dmenu.sh"), ["-p", "Chọn", "-i"], { input: "a\nb c\n", env, encoding: "utf8" });
    assert.equal(out, "b c\n");
    assert.deepEqual(fs.readdirSync(run), []);
    fs.rmSync(run, { recursive: true }); fs.rmSync(bin, { recursive: true });
});

// audit 10 R1#10: the shell reloaded / crashed while the launcher waited for a pick — nobody ever
// wrote the FIFO and the script (and whatever piped into it) hung for ever
test("scripts/dmenu.sh: no answer (the shell went away) → gives up, exit 1, folder removed; the shell answers \"\" when it goes", () => {
    const run = fs.mkdtempSync(path.join(os.tmpdir(), "sell-run-"));
    const bin = fs.mkdtempSync(path.join(os.tmpdir(), "sell-bin-"));
    fs.writeFileSync(path.join(bin, "qs"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    const env = Object.assign({}, process.env, { PATH: bin + ":" + process.env.PATH, XDG_RUNTIME_DIR: run, SELL_DMENU_TIMEOUT: "1" });
    const r = require("node:child_process").spawnSync(path.join(__dirname, "..", "scripts", "dmenu.sh"), [], { input: "a\n", env, encoding: "utf8", timeout: 15000 });
    assert.equal(r.signal, null, "hung");
    assert.equal(r.status, 1);
    assert.equal(r.stdout, "");
    assert.deepEqual(fs.readdirSync(run), []);
    fs.rmSync(run, { recursive: true }); fs.rmSync(bin, { recursive: true });
    const qml = fs.readFileSync(path.join(__dirname, "..", "services", "Dmenu.qml"), "utf8");
    assert.match(qml, /Component\.onDestruction:\s*answer\(""\)/, "a reload answers the waiting script at once");
});
