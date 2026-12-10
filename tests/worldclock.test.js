const test = require("node:test");
const assert = require("node:assert");
const { execFileSync } = require("node:child_process");
const W = require("../lib/worldclock.js");

test("worldclock: zones parse, labels default to the city, bad / repeated / extra ones dropped", () => {
    assert.deepStrictEqual(W.zones("Asia/Tokyo, Europe/London=Nhà ;America/Argentina/Buenos_Aires"), [
        { zone: "Asia/Tokyo", label: "Tokyo" },
        { zone: "Europe/London", label: "Nhà" },
        { zone: "America/Argentina/Buenos_Aires", label: "Buenos Aires" }
    ]);
    assert.deepStrictEqual(W.zones("../../etc/passwd, Asia/../x, $(id), Asia/Tokyo, Asia/Tokyo, UTC"),
        [{ zone: "Asia/Tokyo", label: "Tokyo" }, { zone: "UTC", label: "UTC" }]);
    assert.deepStrictEqual(W.zones(null), []);
    assert.strictEqual(W.zones("UTC,GMT,Asia/A,Asia/B,Asia/C,Asia/D,Asia/E").length, W.MAX);
});

test("worldclock: zones are arguments of the script, never inside it; unknown zone → ?", () => {
    const list = W.zones("UTC, Nowhere/Atall");
    const a = W.argv(list);
    assert.deepStrictEqual(a.slice(-2), ["UTC", "Nowhere/Atall"]);
    assert.ok(!a[2].includes("UTC"));
    const out = execFileSync(a[0], a.slice(1), { encoding: "utf8" });
    const offs = W.offsets(out, 2);
    // a machine without tzdata says ? for UTC too; with it, UTC is +0000
    assert.ok(offs[0] === 0 || offs[0] === null);
    assert.strictEqual(offs[1], null);
});

test("worldclock: offsets, shifted wall time and the day against ours", () => {
    assert.deepStrictEqual(W.offsets("+0900\n-0330\n?\n", 4), [540, -210, null, null]);
    const now = new Date(Date.UTC(2026, 11, 5, 23, 30));
    const tokyo = W.shift(now, 540);                  // 08:30 next day in Tokyo
    assert.strictEqual(tokyo.getHours(), 8);
    assert.strictEqual(tokyo.getMinutes(), 30);
    const here = W.shift(now, -now.getTimezoneOffset());
    assert.strictEqual(here.getTime(), now.getTime());
    assert.strictEqual(W.dayDiff(here, W.shift(now, -now.getTimezoneOffset() + 24 * 60)), 1);
    assert.strictEqual(W.dayDiff(here, W.shift(now, -now.getTimezoneOffset() - 24 * 60)), -1);
    assert.strictEqual(W.dayDiff(here, here), 0);
});
