// 6.141: a search hit stays in view while the page above it is still filling in (a Wi-Fi list that
// grows after the jump) — until the user scrolls or the pin runs out.
const test = require("node:test");
const assert = require("node:assert/strict");
const J = require("../lib/settingsjump.js");

test("scrollFor: the row 40 px below the top, within the page", () => {
    assert.equal(J.scrollFor(500, 2000, 600), 460);
    assert.equal(J.scrollFor(10, 2000, 600), 0);
    assert.equal(J.scrollFor(1900, 2000, 600), 1400);
    assert.equal(J.scrollFor(300, 400, 600), 0);   // shorter than the view
});

test("pinStep: follows the row while the page grows, stops when the user scrolls or time is up", () => {
    const pin = J.pin(1000);
    // the Wi-Fi list above grew by 300 px: scroll on to the row
    let s = J.pinStep(pin, 2000, false, 460, 800, 2300, 600);
    assert.equal(s.y, 760); assert.equal(s.keep, true);
    // nothing moved: nothing to do, still pinned
    s = J.pinStep(pin, 2100, false, 760, 800, 2300, 600);
    assert.equal(s.y, null); assert.equal(s.keep, true);
    // the page shrank and the view moved itself (bounds): not the user — follow on
    s = J.pinStep(pin, 2150, false, 622, 900, 1594, 600);
    assert.equal(s.y, 860); assert.equal(s.keep, true);
    // the user scrolled (drag, flick, wheel): let go
    s = J.pinStep(pin, 2200, true, 300, 900, 2400, 600);
    assert.equal(s.keep, false); assert.equal(s.y, null);
    // time is up
    s = J.pinStep(J.pin(1000), 1000 + J.PIN_MS + 1, false, 460, 800, 2300, 600);
    assert.equal(s.keep, false);
});

// roadmap 5.96: a description with a value in it ("%1 mục…", "giữ %1 ngày") showed the raw %1 in the search
// results — the value is the page's own; the result says "…" there
test("searchDesc: no raw %N in a search result", () => {
    assert.equal(J.searchDesc("giữ %1 ngày rồi tự xoá"), "giữ … ngày rồi tự xoá");
    assert.equal(J.searchDesc("%1 mục đã xoá trên máy"), "… mục đã xoá trên máy");
    assert.equal(J.searchDesc("từ %1 đến %2"), "từ … đến …");
    assert.equal(J.searchDesc("100% xong"), "100% xong");
    assert.equal(J.searchDesc(""), "");
});
