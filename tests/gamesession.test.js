// 6.148: the report after a play session (lib/gamesession.js)
const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../lib/gamesession.js");
const H = require("../lib/gamehud.js");

test("a session's AVG and 1 % / 0.1 % low match the HUD's own over the same frames (whole session, no frame list)", () => {
    const s = S.start("eldenring.exe", 1000);
    const fts = [];
    for (let i = 0; i < 5000; i++) fts.push(i % 100 === 0 ? 33333 : i % 1000 === 7 ? 50000 : 16667);
    S.frames(s, fts.slice(0, 2500), 2000);
    S.frames(s, fts.slice(2500), 3000);
    const sum = S.summary(s);
    const ref = H.stats(fts.map(ft => ({ t: 3000, ft })), 3000);
    assert.equal(sum.frames, 5000);
    assert.ok(Math.abs(sum.avg - ref.avg) < 0.01, sum.avg + " vs " + ref.avg);
    assert.ok(Math.abs(sum.low1 - ref.low1) / ref.low1 < 0.01, sum.low1 + " vs " + ref.low1);     // within a 50 µs bucket
    assert.ok(Math.abs(sum.low01 - ref.low01) / ref.low01 < 0.01, sum.low01 + " vs " + ref.low01);
    assert.equal(sum.exe, "eldenring.exe");
    assert.equal(sum.durMs, 2000);
});

test("hardware: highest temperatures, average power; missing readings (-1) ignored", () => {
    const s = S.start("x", 0);
    S.hw(s, { gpuTemp: 60, cpuTemp: 70, gpuPower: 100, cpuPower: 50 });
    S.hw(s, { gpuTemp: 75, cpuTemp: -1, gpuPower: 200, cpuPower: -1 });
    S.hw(s, null);
    const sum = S.summary(s);
    assert.equal(sum.gpuTempMax, 75);
    assert.equal(sum.cpuTempMax, 70);
    assert.equal(sum.gpuPowerAvg, 150);
    assert.equal(sum.cpuPowerAvg, 50);
    assert.equal(S.summary(S.start("y", 0)).gpuTempMax, -1);
});

test("ended: sessions silent for longer than the gap", () => {
    const all = { a: S.start("a", 0), b: S.start("b", 0) };
    S.frames(all.a, [16000], 10000);
    S.frames(all.b, [16000], 1000);
    assert.deepEqual(S.ended(all, 7000, 5000), ["b"]);
    assert.deepEqual(S.ended(all, 4000, 5000), []);
    assert.deepEqual(S.ended({}, 1, 1), []);
});

test("worth: long enough and with frames", () => {
    const s = S.start("a", 0);
    assert.equal(S.worth(S.summary(s), 60000), false);
    S.frames(s, [16000], 120000);
    assert.equal(S.worth(S.summary(s), 60000), true);
    assert.equal(S.worth(S.summary(s), 600000), false);
});

test("history: newest first per game, capped per game and in games; bad file → empty", () => {
    let h = {};
    for (let i = 0; i < 25; i++) h = S.remember(h, { exe: "a", start: i, durMs: 1, frames: 1, avg: 60 });
    assert.equal(h.a.length, 20);
    assert.equal(h.a[0].start, 24);
    for (let i = 0; i < 60; i++) h = S.remember(h, { exe: "g" + i, start: 100 + i, durMs: 1, frames: 1, avg: 60 });
    assert.equal(Object.keys(h).length, 50);
    assert.ok(!h.a, "the game played longest ago goes first");
    assert.deepEqual(S.parseHistory("nope"), {});
    assert.deepEqual(S.parseHistory('{"a":[{"start":1,"durMs":5,"avg":60,"frames":3},{"x":1}],"b":"bad"}'), { a: [{ start: 1, durMs: 5, avg: 60, frames: 3 }] });
});

test("text: a short summary line, numbers rounded, missing ones left out", () => {
    const tr = s => s;
    const t = S.text({ exe: "sekiro.exe", durMs: (72 * 60 + 5) * 1000, avg: 61.4, low1: 47.2, low01: 39.9, gpuTempMax: 72, cpuTempMax: -1, gpuPowerAvg: 151.2, cpuPowerAvg: -1 }, tr);
    assert.equal(t.title, "Phiên chơi sekiro.exe: 1 giờ 12 phút");
    assert.equal(t.body, "AVG 61 FPS · 1% 47 · 0.1% 40 · GPU tối đa 72 °C · GPU 151 W");
    assert.equal(S.duration(45 * 1000, tr), "1 phút");
    assert.equal(S.duration(3 * 60000, tr), "3 phút");
});
