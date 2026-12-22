const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const T = require("../lib/inputtest.js");
const S = path.join(__dirname, "../scripts/mouse-dpi.py");
const SPEAKS = "05010906a101850105c005010900a1018505090315c0";

function tree(t, nodes) {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "mdpi-"));
    t.after(() => fs.rmSync(d, { recursive: true, force: true }));
    fs.mkdirSync(path.join(d, "dev"));
    for (const [name, id, desc, mode] of nodes) {
        const dev = path.join(d, "sys", name, "device");
        fs.mkdirSync(dev, { recursive: true });
        fs.writeFileSync(path.join(dev, "uevent"), `DRIVER=hid-generic\nHID_ID=0003:0000${id}:00000099\n`);
        fs.writeFileSync(path.join(dev, "report_descriptor"), Buffer.from(desc, "hex"));
        spawnSync("mkfifo", ["-m", mode || "600", path.join(d, "dev", name)]);
    }
    return [path.join(d, "sys"), path.join(d, "dev")];
}

test("mouse-dpi: only a Razer interface that has the speed report is read", t => {
    const run = (...n) => spawnSync("python3", ["-I", S, ...tree(t, n)], { encoding: "utf8", input: "" });
    let r = run(["hidraw0", "046D", SPEAKS], ["hidraw1", "1532", "05010902a1010901c0"]);
    assert.deepEqual([r.stdout, r.status], ["none\n", 2]);
    r = run(["hidraw0", "1532", SPEAKS]);
    assert.deepEqual([r.stdout, r.status], ["ready\n", 0], "stdin closed: it ends");
    if (process.getuid() !== 0) { r = run(["hidraw0", "1532", SPEAKS, "000"]); assert.deepEqual([r.stdout, r.status], ["denied\n", 3]); }
    assert.equal(spawnSync("python3", ["-I", S, "--help"], { encoding: "utf8" }).status, 64);
});

test("mouse-dpi: each speed the mouse tells becomes one line; other reports do not", async t => {
    const [sys, dev] = tree(t, [["hidraw5", "1532", SPEAKS]]);
    const p = spawn("python3", ["-I", S, sys, dev]);
    t.after(() => p.kill());
    let out = "";
    p.stdout.on("data", b => out += b);
    const until = async re => { for (let i = 0; i < 100 && !re.test(out); i++) await new Promise(r => setTimeout(r, 50)); assert.match(out, re); };
    await until(/ready\n/);
    const f = fs.openSync(path.join(dev, "hidraw5"), "w"), send = async hex => { fs.writeSync(f, Buffer.from(hex.padEnd(32, "0"), "hex")); await new Promise(r => setTimeout(r, 60)); };
    await send("050206400640"); await send("0402ffff"); await send("050200000000"); await send("05020c800c80");
    await until(/dpi 3200 3200\n/);
    assert.equal(out, "ready\ndpi 1600 1600\ndpi 3200 3200\n");
    fs.closeSync(f);
});

test("dpi: the speed now, every speed seen in order, and how many changes", () => {
    let s = T.DPI0;
    for (const l of ["ready", "dpi 6400 6400", "dpi 400 400", "dpi 800 800", "dpi 400 400", "junk", "dpi 0 0"]) s = T.dpi(s, l);
    assert.deepEqual(s, { access: "ready", now: "400", levels: [400, 800, 6400], count: 4 });
    assert.equal(T.dpi(T.DPI0, "dpi 800 1600").now, "800 × 1600");
    assert.equal(T.dpi(T.DPI0, "denied").access, "denied");
});

test("one reader for the OSD and the tester: it runs only when one of them wants it, and again when a device is plugged in", () => {
    const src = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
    const s = src("services/MouseDpi.qml"), m = src("modules/settings/MouseTester.qml");
    assert.match(s, /wanted: testers > 0 \|\| \(Config\.get\("osd\.enabled", true\) && Config\.get\("osd\.mouseDpi", true\)\)/);
    assert.match(s, /running: root\.wanted && root\.on/);
    assert.match(s, /onDevicesChanged\(\) \{ root\.on = false; again\.restart\(\); \}/);
    assert.match(m, /Component\.onDestruction: if \(counted\) MouseDpi\.testers--/);
    assert.match(src("modules/osd/Osd.qml"), /onChanged\(\) \{ if \(Config\.get\("osd\.mouseDpi", true\)\) win\.pop\("dpi"\); \}/);
    assert.match(src("modules/settings/pages/NotifPowerPage.qml"), /CfgSwitch \{ key: "osd\.mouseDpi"; def: true \}/);
});
