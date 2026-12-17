// 6.152: lib/rgbreact.js — RGB lights reacting to music / temperature / events; scripts/rgb-direct.py's
// packets checked against a fake OpenRGB server.
const test = require("node:test");
const assert = require("node:assert");
const net = require("net");
const path = require("path");
const { spawn } = require("child_process");
const R = require("../lib/rgbreact.js");

test("settings(): unknown values off", () => {
    assert.deepEqual(R.settings(null), { mode: "off", notify: false, padLow: false, recording: false });
    assert.deepEqual(R.settings({ mode: "temp", notify: true, padLow: 1 }), { mode: "temp", notify: true, padLow: false, recording: false });
    assert.equal(R.settings({ mode: "disco" }).mode, "off");
});

test("colours: temperature green → yellow → red, brightness scale, the hotter sensor", () => {
    assert.equal(R.tempColor(30), "00FF00");
    assert.equal(R.tempColor(65), "FFFF00");
    assert.equal(R.tempColor(95), "FF0000");
    assert.equal(R.tempColor(55), "80FF00");
    assert.equal(R.scale("#ff8000", 0.5), "804000");
    assert.equal(R.scale("#ffff8000", 1), "FF8000");   // (Qt's #AARRGGBB)
    assert.equal(R.scale("nope", 1), "000000");
    assert.equal(R.hottest(55, 71), 71);
    assert.equal(R.hottest(-1, 0), -1);
});

test("level(): Cava's bars, up at once, down slowly", () => {
    assert.equal(R.level([], 0), 0);
    assert.equal(R.level([0.4, 0.4], 0), 1);           // (×2.5, capped)
    assert.ok(Math.abs(R.level([0.1, 0.1], 0) - 0.25) < 1e-9);
    assert.ok(Math.abs(R.level([0, 0], 1) - 0.8) < 1e-9);   // falls by a fifth a frame
});

test("frame(): a flash over everything, then the recording pulse, then the mode; nothing → null", () => {
    const base = { now: 10000, mode: "music", base: "0000FF", level: 1, temp: 70, flash: null, recording: false };
    assert.equal(R.frame(base), "0000FF");
    assert.equal(R.frame(Object.assign({}, base, { level: 0 })), "000014");
    assert.equal(R.frame(Object.assign({}, base, { flash: { at: 10000, color: "#00ff00" } })), "00FF00");
    assert.equal(R.frame(Object.assign({}, base, { flash: { at: 9800, color: "#00ff00" } })), "000000");   // (the dark half)
    assert.equal(R.frame(Object.assign({}, base, { flash: { at: 10000 - R.FLASH_MS, color: "#00ff00" } })), "0000FF");   // (over)
    assert.equal(R.frame(Object.assign({}, base, { recording: true, now: 1000 })), "FF0000");   // (top of the pulse)
    assert.equal(R.frame(Object.assign({}, base, { recording: true, now: 0 })), "330000");
    assert.equal(R.frame(Object.assign({}, base, { mode: "temp" })), R.tempColor(70));
    assert.equal(R.frame(Object.assign({}, base, { mode: "temp", temp: -1 })), null);
    assert.equal(R.frame(Object.assign({}, base, { mode: "off" })), null);
});

test("pace: fast only while something moves; a colour sent at most every minMs, never twice", () => {
    assert.equal(R.tickMs({ mode: "off" }), 0);
    assert.equal(R.tickMs({ mode: "temp" }), 2000);
    assert.equal(R.tickMs({ mode: "off", flash: {} }), 66);
    assert.equal(R.due(null, "FF0000", 0, 100), true);
    assert.equal(R.due({ color: "FF0000", at: 0 }, "FF0000", 500, 100), false);
    assert.equal(R.due({ color: "FF0000", at: 0 }, "00FF00", 50, 100), false);
    assert.equal(R.due({ color: "FF0000", at: 0 }, "00FF00", 100, 100), true);
    assert.equal(R.due(null, null, 0, 0), false);
});

const DEVS = [{ index: 0, modes: ["Direct", "Static"], leds: 3 }, { index: 1, modes: ["Static"], leds: 8 }, { index: 2, modes: ["Direct"], leds: 0 },
              { index: 3, modes: ["Off", "Direct"], leds: 1 }];
test("only devices with Direct and LEDs: the client argv, the helper's line", () => {
    assert.deepEqual(R.directArgv(DEVS), ["openrgb", "--nodetect", "-d", "0", "-m", "Direct", "-d", "3", "-m", "Direct"]);
    assert.equal(R.directArgv([DEVS[1]]), null);
    assert.equal(R.line(DEVS, "FF8000"), "0:3:FF8000 3:1:FF8000");
    assert.equal(R.line(DEVS, "bad"), "0:3:000000 3:1:000000");
});

test("scripts/rgb-direct.py speaks OpenRGB's protocol: client name, then UpdateLEDs per device", async () => {
    const got = [];
    const server = net.createServer(sock => sock.on("data", b => got.push(b)));
    await new Promise(r => server.listen(0, "127.0.0.1", r));
    const port = server.address().port;
    const py = spawn("python3", [path.join(__dirname, "../scripts/rgb-direct.py"), "127.0.0.1", String(port)], { stdio: ["pipe", "ignore", "pipe"] });
    py.stdin.write("0:2:FF8000 3:1:00FF00\nbad line 9:x:00\n");
    py.stdin.end();
    const code = await new Promise(r => py.on("exit", r));
    await new Promise(r => setTimeout(r, 50));
    server.close();
    assert.equal(code, 0);
    const all = Buffer.concat(got);
    const packets = [];
    for (let o = 0; o + 16 <= all.length;) {
        assert.equal(all.toString("ascii", o, o + 4), "ORGB");
        const dev = all.readUInt32LE(o + 4), id = all.readUInt32LE(o + 8), size = all.readUInt32LE(o + 12);
        packets.push({ dev, id, data: all.subarray(o + 16, o + 16 + size) });
        o += 16 + size;
    }
    assert.deepEqual(packets.map(p => [p.dev, p.id]), [[0, 50], [0, 1050], [3, 1050]]);
    assert.equal(packets[0].data.toString("ascii"), "sell-shell\0");
    const u = packets[1].data;   // data size, count, then R G B 0 per LED
    assert.equal(u.readUInt32LE(0), u.length);
    assert.equal(u.readUInt16LE(4), 2);
    assert.deepEqual([...u.subarray(6)], [255, 128, 0, 0, 255, 128, 0, 0]);
    assert.deepEqual([...packets[2].data.subarray(6)], [0, 255, 0, 0]);
});
