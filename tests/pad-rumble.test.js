// 6.144.3: scripts/pad-rumble.py — the ff_effect bytes the kernel expects (64-bit), and only event nodes
const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const S = path.join(__dirname, "../scripts/pad-rumble.py");
const run = (...a) => spawnSync("python3", ["-I", S, ...a], { encoding: "utf8" });

test("--dry: 48-byte ff_effect, EVIOCSFF / EVIOCRMFF numbers, FF_RUMBLE with length and magnitudes", () => {
    const [size, sff, rmff, hex] = run("--dry", "400", "65535", "4096").stdout.trim().split(" ");
    assert.equal(size, "48");
    assert.equal(sff, "0x40304580");
    assert.equal(rmff, "0x40044581");
    const b = Buffer.from(hex, "hex");
    assert.equal(b.length, 48);
    assert.equal(b.readUInt16LE(0), 0x50);       // FF_RUMBLE
    assert.equal(b.readInt16LE(2), -1);          // a new effect
    assert.equal(b.readUInt16LE(10), 400);       // replay.length
    assert.equal(b.readUInt16LE(16), 65535);     // u.rumble.strong_magnitude (the union at 16)
    assert.equal(b.readUInt16LE(18), 4096);      // weak
});

test("bounds: length 50–3000 ms, magnitudes 0–65535, junk → defaults", () => {
    const b = a => Buffer.from(run("--dry", ...a).stdout.trim().split(" ")[3], "hex");
    assert.equal(b(["99999"]).readUInt16LE(10), 3000);
    assert.equal(b(["1"]).readUInt16LE(10), 50);
    assert.equal(b(["x"]).readUInt16LE(10), 500);
    assert.equal(b(["500", "-5"]).readUInt16LE(16), 0);
});

test("refuses anything but /dev/input/eventN", () => {
    for (const p of ["/dev/input/js0", "/etc/passwd", "/dev/input/event1/../../sda", "/dev/input/event"]) {
        const r = run(p);
        assert.equal(r.status, 2, p);
    }
});
