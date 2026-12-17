const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../lib/autoloc.js");

test("parse: ipinfo.io and ipapi.co answers", () => {
    assert.deepEqual(A.parse({ ip: "1.2.3.4", city: "Ho Chi Minh City", region: "Ho Chi Minh", country: "VN", loc: "10.8230,106.6296", timezone: "Asia/Ho_Chi_Minh" }),
        { city: "Ho Chi Minh City", country: "VN", lat: 10.823, lon: 106.6296, timezone: "Asia/Ho_Chi_Minh" });
    assert.deepEqual(A.parse({ city: "Tokyo", country_name: "Japan", latitude: 35.69, longitude: 139.69, timezone: "Asia/Tokyo" }),
        { city: "Tokyo", country: "Japan", lat: 35.69, lon: 139.69, timezone: "Asia/Tokyo" });
});

test("parse: broken / partial answers", () => {
    assert.equal(A.parse(null), null);
    assert.equal(A.parse({ error: true, reason: "RateLimited" }), null);
    assert.equal(A.parse({ city: "X", loc: "abc" }), null);
    assert.equal(A.parse({ city: "X", loc: "95,10" }), null);                     // latitude out of range
    const noTz = A.parse({ city: "X", loc: "1,2", timezone: "../../etc/passwd" });
    assert.equal(noTz.timezone, "");                                               // not a zone name
    assert.equal(A.parse({ loc: "1,2" }).city, "");
    assert.equal(A.parse({ city: "x".repeat(200), loc: "1,2" }).city.length, 80);
});

test("tzAction: off / ask / auto, only a known zone that differs, asked once", () => {
    const zones = ["Asia/Tokyo", "Asia/Ho_Chi_Minh"];
    assert.equal(A.tzAction("off", "Asia/Tokyo", "Asia/Ho_Chi_Minh", zones, []), "none");
    assert.equal(A.tzAction("ask", "Asia/Tokyo", "Asia/Ho_Chi_Minh", zones, []), "ask");
    assert.equal(A.tzAction("ask", "Asia/Tokyo", "Asia/Ho_Chi_Minh", zones, ["Asia/Tokyo"]), "none");
    assert.equal(A.tzAction("auto", "Asia/Tokyo", "Asia/Ho_Chi_Minh", zones, []), "set");
    assert.equal(A.tzAction("auto", "Asia/Tokyo", "Asia/Ho_Chi_Minh", zones, ["Asia/Tokyo"]), "none");   // (tried once: polkit refused)
    assert.equal(A.tzAction("auto", "Asia/Tokyo", "Asia/Tokyo", zones, []), "none");
    assert.equal(A.tzAction("auto", "Mars/Base", "Asia/Tokyo", zones, []), "none");
    assert.equal(A.tzAction("auto", "", "Asia/Tokyo", zones, []), "none");
    assert.equal(A.tzAction("auto", "Asia/Tokyo", "", [], []), "none");           // zones not read yet
});

test("allowed: on, and the location switch not turned off", () => {
    assert.equal(A.allowed(true, true, true), true);
    assert.equal(A.allowed(true, false, false), true);     // no switch on this machine
    assert.equal(A.allowed(true, true, false), false);
    assert.equal(A.allowed(false, true, true), false);
});
