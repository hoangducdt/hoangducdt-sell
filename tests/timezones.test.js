const test = require("node:test");
const assert = require("node:assert/strict");
const TZ = require("../lib/timezones.js");

const zones = ["America/New_York", "Asia/Ho_Chi_Minh", "Asia/Shanghai", "Asia/Hong_Kong", "Europe/London", "Australia/Lord_Howe", "UTC"];

test("timezones: search by city or region, spaces = underscores, case-insensitive; the city's start ranks first", () => {
    assert.deepEqual(TZ.search(zones, "ho chi"), ["Asia/Ho_Chi_Minh"]);
    assert.deepEqual(TZ.search(zones, "Hồ Chí Minh"), ["Asia/Ho_Chi_Minh"]);
    assert.deepEqual(TZ.search(zones, "HONG"), ["Asia/Hong_Kong"]);
    assert.deepEqual(TZ.search(zones, "lo"), ["Europe/London", "Australia/Lord_Howe"]);   // city starts with it
    assert.deepEqual(TZ.search(zones, "asia").length, 3);
    assert.deepEqual(TZ.search(zones, ""), []);
    assert.equal(TZ.search(zones, "a", 2).length, 2);
});

test("timezones: shown as 'City · Region'", () => {
    assert.equal(TZ.label("Asia/Ho_Chi_Minh"), "Ho Chi Minh · Asia");
    assert.equal(TZ.label("America/Argentina/Buenos_Aires"), "Buenos Aires · America/Argentina");
    assert.equal(TZ.label("UTC"), "UTC");
});
