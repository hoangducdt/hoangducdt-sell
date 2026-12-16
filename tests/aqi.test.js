const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../lib/aqi.js");

// 6.73.4: the air quality widget (Open-Meteo air quality, at the weather city's coordinates)
test("url: coordinates + the scale's index; none without coordinates", () => {
    const u = A.url({ lat: 21.03, lon: 105.85 }, "us");
    assert.match(u, /^https:\/\/air-quality-api\.open-meteo\.com\/v1\/air-quality\?/);
    assert.match(u, /latitude=21\.03&longitude=105\.85/);
    assert.match(u, /current=us_aqi,pm2_5,pm10/);
    assert.match(A.url({ lat: 1, lon: 2 }, "eu"), /current=european_aqi,pm2_5,pm10/);
    assert.equal(A.url(null, "us"), "");
    assert.equal(A.url({ lat: "x", lon: 2 }, "us"), "");
});

test("parse: the current values, rounded; junk → null", () => {
    assert.deepEqual(A.parse({ current: { us_aqi: 87.4, pm2_5: 28.66, pm10: 40.2 } }, "us"), { aqi: 87, pm25: 28.7, pm10: 40.2 });
    assert.deepEqual(A.parse({ current: { european_aqi: 33, pm2_5: null, pm10: 9 } }, "eu"), { aqi: 33, pm25: null, pm10: 9 });
    assert.equal(A.parse({ current: { pm2_5: 3 } }, "us"), null);
    assert.equal(A.parse(null, "us"), null);
    assert.equal(A.parse({ error: true, reason: "x" }, "us"), null);
});

test("level: US and European bands", () => {
    const us = [[0, 0], [50, 0], [51, 1], [100, 1], [101, 2], [150, 2], [151, 3], [200, 3], [201, 4], [300, 4], [301, 5], [999, 5]];
    for (const [v, i] of us) assert.equal(A.level(v, "us").index, i, "us " + v);
    const eu = [[0, 0], [20, 0], [21, 1], [40, 1], [41, 2], [60, 2], [61, 3], [80, 3], [81, 4], [100, 4], [101, 5]];
    for (const [v, i] of eu) assert.equal(A.level(v, "eu").index, i, "eu " + v);
    assert.equal(A.level(10, "us").label, "Tốt");
    assert.equal(A.LEVELS.length, 6);
    for (const l of A.LEVELS) assert.match(l.color, /^#[0-9a-f]{6}$/i);
});

test("aqi widget type: scale choice, info category", () => {
    const W = require("../lib/widgets.js");
    assert.equal(W.TYPES.aqi.category, "info");
    assert.deepEqual(W.TYPES.aqi.schema.find(s => s.key === "scale").choices.map(c => c.value), ["us", "eu"]);
});
