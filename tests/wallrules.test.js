const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../lib/wallrules.js");

const at = (h, m) => new Date(2026, 5, 21, h, m);
const ctx = (o) => Object.assign({ now: at(12, 0), sun: { rise: 6 * 60, set: 18 * 60 }, weather: "clear", onBattery: false, battery: 1, outputs: ["eDP-1"] }, o || {});

test("time: inside the range, across midnight, bad times never match", () => {
    const c = { kind: "time", from: "08:00", to: "17:30" };
    assert.equal(R.condOk(c, ctx({ now: at(8, 0) })), true);
    assert.equal(R.condOk(c, ctx({ now: at(17, 30) })), false);
    assert.equal(R.condOk(c, ctx({ now: at(7, 59) })), false);
    const n = { kind: "time", from: "22:00", to: "06:00" };
    assert.equal(R.condOk(n, ctx({ now: at(23, 0) })), true);
    assert.equal(R.condOk(n, ctx({ now: at(3, 0) })), true);
    assert.equal(R.condOk(n, ctx({ now: at(12, 0) })), false);
    assert.equal(R.condOk({ kind: "time", from: "25:00", to: "x" }, ctx()), false);
});

test("sun: day / night / dawn / dusk from sunrise-sunset; unknown place never matches", () => {
    const k = is => ({ kind: "sun", is });
    assert.equal(R.condOk(k("day"), ctx({ now: at(12, 0) })), true);
    assert.equal(R.condOk(k("night"), ctx({ now: at(12, 0) })), false);
    assert.equal(R.condOk(k("night"), ctx({ now: at(22, 0) })), true);
    assert.equal(R.condOk(k("dawn"), ctx({ now: at(6, 30) })), true);
    assert.equal(R.condOk(k("dawn"), ctx({ now: at(8, 0) })), false);
    assert.equal(R.condOk(k("dusk"), ctx({ now: at(17, 40) })), true);
    assert.equal(R.condOk(k("day"), ctx({ sun: null })), false);
    assert.equal(R.condOk(k("day"), ctx({ sun: { polar: "day" } })), true);
    assert.equal(R.condOk(k("night"), ctx({ sun: { polar: "night" } })), true);
});

test("weather: from the forecast's icon; nothing read yet never matches", () => {
    assert.equal(R.weatherKind("clear_day"), "clear");
    assert.equal(R.weatherKind("partly_cloudy_night"), "cloudy");
    assert.equal(R.weatherKind("cloud"), "cloudy");
    assert.equal(R.weatherKind("rainy"), "rain");
    assert.equal(R.weatherKind("weather_snowy"), "snow");
    assert.equal(R.weatherKind("thunderstorm"), "storm");
    assert.equal(R.weatherKind("foggy"), "fog");
    assert.equal(R.weatherKind(""), "");
    assert.equal(R.condOk({ kind: "weather", is: "rain" }, ctx({ weather: "rain" })), true);
    assert.equal(R.condOk({ kind: "weather", is: "rain" }, ctx({ weather: "" })), false);
});

test("power and battery: on battery, plugged in, below a level (on battery only)", () => {
    assert.equal(R.condOk({ kind: "power", is: "battery" }, ctx({ onBattery: true })), true);
    assert.equal(R.condOk({ kind: "power", is: "ac" }, ctx({ onBattery: true })), false);
    assert.equal(R.condOk({ kind: "power", is: "ac" }, ctx()), true);
    assert.equal(R.condOk({ kind: "battery", below: 20 }, ctx({ onBattery: true, battery: 0.15 })), true);
    assert.equal(R.condOk({ kind: "battery", below: 20 }, ctx({ onBattery: true, battery: 0.5 })), false);
    assert.equal(R.condOk({ kind: "battery", below: 20 }, ctx({ onBattery: false, battery: 0.1 })), false);
});

test("screens: how many, or one whose name / make / model contains a text", () => {
    assert.equal(R.condOk({ kind: "screens", min: 2 }, ctx({ outputs: ["eDP-1"] })), false);
    assert.equal(R.condOk({ kind: "screens", min: 2 }, ctx({ outputs: ["eDP-1", "HDMI-A-1 Dell U2720Q"] })), true);
    assert.equal(R.condOk({ kind: "output", has: "dell" }, ctx({ outputs: ["eDP-1", "HDMI-A-1 Dell U2720Q"] })), true);
    assert.equal(R.condOk({ kind: "output", has: "lg" }, ctx({ outputs: ["eDP-1"] })), false);
    assert.equal(R.condOk({ kind: "output", has: "" }, ctx()), false);
    assert.equal(R.condOk({ kind: "nope" }, ctx()), false);
});

test("ruleOk: ALL / ANY; a rule without conditions never matches", () => {
    const day = { kind: "sun", is: "day" }, rain = { kind: "weather", is: "rain" };
    assert.equal(R.ruleOk({ match: "all", conds: [day, rain] }, ctx({ weather: "clear" })), false);
    assert.equal(R.ruleOk({ match: "any", conds: [day, rain] }, ctx({ weather: "clear" })), true);
    assert.equal(R.ruleOk({ conds: [day, rain] }, ctx({ weather: "rain" })), true);   // default all
    assert.equal(R.ruleOk({ match: "any", conds: [] }, ctx()), false);
    assert.equal(R.ruleOk(null, ctx()), false);
});

test("active: the first matching rule that has wallpapers, else -1", () => {
    const rules = [
        { name: "a", conds: [{ kind: "weather", is: "rain" }], walls: ["/w/rain"] },
        { name: "b", conds: [{ kind: "sun", is: "day" }], walls: [] },
        { name: "c", conds: [{ kind: "sun", is: "day" }], walls: ["/w/day.jpg"] }
    ];
    assert.equal(R.active(rules, ctx()), 2);
    assert.equal(R.active(rules, ctx({ weather: "rain" })), 0);
    assert.equal(R.active(rules, ctx({ now: at(23, 0) })), -1);
    assert.equal(R.active(undefined, ctx()), -1);
    assert.equal(R.active([{ off: true, conds: [{ kind: "sun", is: "day" }], walls: ["/x.jpg"] }], ctx()), -1);
});

test("pool: files and folders of the rule, only those that exist in the library", () => {
    const files = ["/w/rain/1.jpg", "/w/rain/2.png", "/w/rainbow.jpg", "/w/day.jpg", "/w/x/y.jpg"];
    assert.deepEqual(R.pool(["/w/rain"], files), ["/w/rain/1.jpg", "/w/rain/2.png"]);
    assert.deepEqual(R.pool(["/w/rain/", "/w/day.jpg", "/w/gone.jpg"], files), ["/w/rain/1.jpg", "/w/rain/2.png", "/w/day.jpg"]);
    assert.deepEqual(R.pool([], files), []);
    assert.deepEqual(R.pool(["/w/day.jpg", "/w/day.jpg"], files), ["/w/day.jpg"]);
});

test("normalize: junk dropped, values bounded, at most MAX rules / conditions", () => {
    const n = R.normalize([
        null, "x",
        { name: " Mưa ", match: "ANY", conds: [{ kind: "weather", is: "rain" }, { kind: "bad" }, { kind: "battery", below: 500 }], walls: ["/a", 3, "", "/a"] },
        { conds: [{ kind: "time", from: "8:00", to: "17:00" }] }
    ]);
    assert.equal(n.length, 2);
    assert.equal(n[0].name, "Mưa");
    assert.equal(n[0].match, "any");
    assert.deepEqual(n[0].conds, [{ kind: "weather", is: "rain" }, { kind: "battery", below: 100 }]);
    assert.deepEqual(n[0].walls, ["/a"]);
    assert.equal(n[1].match, "all");
    assert.deepEqual(n[1].conds, [{ kind: "time", from: "08:00", to: "17:00" }]);
    assert.equal(R.normalize(Array.from({ length: 50 }, () => ({ conds: [] }))).length, R.MAX);
});

test("dayParts: the time-of-day set — four rules that cover the whole day", () => {
    const d = R.dayParts();
    assert.equal(d.length, 4);
    for (let h = 0; h < 24; h++) assert.equal(d.filter(r => R.ruleOk(r, ctx({ now: at(h, 15) }))).length, 1, "hour " + h);
    for (const r of d) assert.ok(r.name && Array.isArray(r.walls));
});

// audit 10 R1#14: edge cases
test("edge: screens round and clamp, invalid conditions drop out", () => {
    const conds = [0, "2.5", 9, "bad"].map(min => ({ kind: "screens", min }));
    assert.deepEqual(R.normalize([{ conds: conds.concat({ kind: "unknown" }) }])[0].conds, [
        { kind: "screens", min: 1 }, { kind: "screens", min: 3 }, { kind: "screens", min: 8 }
    ]);
});

test("edge: output trims before truncation and defaults to empty", () => {
    const conds = ["  DP-1  ", " " + "x".repeat(81), 42].map(has => ({ kind: "output", has }));
    assert.deepEqual(R.normalize([{ conds }])[0].conds, [
        { kind: "output", has: "DP-1" }, { kind: "output", has: "x".repeat(80) }, { kind: "output", has: "" }
    ]);
});
