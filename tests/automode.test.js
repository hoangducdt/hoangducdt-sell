// 6.1: light / dark by itself — at two times of day, or at sunrise / sunset of the weather city.
process.env.TZ = "Asia/Ho_Chi_Minh";   // UTC+7, no DST: local times below are Hà Nội's
const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../lib/automode.js");

const at = (s) => new Date(s + "+07:00");
const HANOI = { lat: 21.03, lon: 105.85 };
const hm = (m) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(Math.round(m % 60)).padStart(2, "0");

test("sunTimes: Hà Nội at the June solstice — sunrise ~05:13, sunset ~18:42 (±3 min)", () => {
    const t = A.sunTimes(at("2026-06-21T12:00:00"), HANOI.lat, HANOI.lon);
    assert.ok(Math.abs(t.rise - (5 * 60 + 13)) <= 3, "rise " + hm(t.rise));
    assert.ok(Math.abs(t.set - (18 * 60 + 42)) <= 3, "set " + hm(t.set));
});

test("sunTimes: the polar night / midnight sun have no sunrise", () => {
    assert.deepEqual(A.sunTimes(at("2026-12-21T12:00:00"), 78.2, 15.6), { polar: "night" });
    assert.deepEqual(A.sunTimes(at("2026-06-21T12:00:00"), 78.2, 15.6), { polar: "day" });
});

test("plan: off, or a bad config → nothing to apply, no timer", () => {
    assert.deepEqual(A.plan(at("2026-12-15T10:00:00"), { mode: "off" }, null), { mode: null, nextMs: 0 });
    assert.deepEqual(A.plan(at("2026-12-15T10:00:00"), { mode: "schedule", light: "7:00", dark: "7:00" }, null), { mode: null, nextMs: 0 });
    assert.deepEqual(A.plan(at("2026-12-15T10:00:00"), { mode: "schedule", light: "x", dark: "19:00" }, null), { mode: null, nextMs: 0 });
    assert.deepEqual(A.plan(at("2026-12-15T10:00:00"), null, null), { mode: null, nextMs: 0 });
});

test("plan schedule: light from `light` until `dark`, one timer to the next switch", () => {
    const cfg = { mode: "schedule", light: "07:00", dark: "19:00" };
    assert.deepEqual(A.plan(at("2026-12-15T06:59:30"), cfg, null), { mode: "dark", nextMs: 30000 });
    assert.deepEqual(A.plan(at("2026-12-15T07:00:00"), cfg, null), { mode: "light", nextMs: 12 * 3600000 });
    assert.deepEqual(A.plan(at("2026-12-15T23:00:00"), cfg, null), { mode: "dark", nextMs: 8 * 3600000 });
});

test("plan schedule: a light window over midnight (night-shift worker)", () => {
    const cfg = { mode: "schedule", light: "22:00", dark: "06:00" };
    assert.equal(A.plan(at("2026-12-15T23:30:00"), cfg, null).mode, "light");
    assert.equal(A.plan(at("2026-12-15T03:00:00"), cfg, null).mode, "light");
    assert.equal(A.plan(at("2026-12-15T12:00:00"), cfg, null).mode, "dark");
});

test("plan sun: light between sunrise and sunset; after sunset the timer runs to tomorrow's sunrise", () => {
    const cfg = { mode: "sun" };
    const noon = A.plan(at("2026-06-21T12:00:00"), cfg, HANOI);
    assert.equal(noon.mode, "light");
    assert.ok(Math.abs(noon.nextMs - (6 * 60 + 42) * 60000) <= 3 * 60000, "to sunset: " + noon.nextMs);
    const dawn = A.plan(at("2026-06-21T04:00:00"), cfg, HANOI);
    assert.equal(dawn.mode, "dark");
    assert.ok(Math.abs(dawn.nextMs - 73 * 60000) <= 3 * 60000, "to sunrise: " + dawn.nextMs);
    const night = A.plan(at("2026-06-21T22:00:00"), cfg, HANOI);
    assert.equal(night.mode, "dark");
    assert.ok(Math.abs(night.nextMs - (7 * 60 + 13) * 60000) <= 3 * 60000, "to tomorrow's sunrise: " + night.nextMs);
});

test("plan sun: no coordinates yet → nothing (the service asks the weather city for them)", () => {
    assert.deepEqual(A.plan(at("2026-06-21T12:00:00"), { mode: "sun" }, null), { mode: null, nextMs: 0 });
    assert.deepEqual(A.plan(at("2026-06-21T12:00:00"), { mode: "sun" }, { lat: "a", lon: 1 }), { mode: null, nextMs: 0 });
});

test("plan sun: polar night stays dark, midnight sun light, rechecked just after midnight", () => {
    const p = A.plan(at("2026-12-21T12:00:00"), { mode: "sun" }, { lat: 78.2, lon: 15.6 });
    assert.equal(p.mode, "dark");
    assert.equal(p.nextMs, 12 * 3600000 + 60000);
    assert.equal(A.plan(at("2026-06-21T12:00:00"), { mode: "sun" }, { lat: 78.2, lon: 15.6 }).mode, "light");
});

test("coords: rounded to 2 decimals (≈1 km — enough for the sun, no more of where the user is)", () => {
    assert.deepEqual(A.coords(21.02851, 105.80481), { lat: 21.03, lon: 105.8 });
    assert.equal(A.coords("x", 1), null);
    assert.equal(A.coords(91, 0), null);
});
