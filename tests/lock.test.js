const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../lib/lock.js");

test("failDelay: free tries, then a growing wait (capped)", () => {
    assert.equal(L.failDelay(0), 0);
    assert.equal(L.failDelay(2), 0);
    assert.equal(L.failDelay(3), 5);
    assert.equal(L.failDelay(4), 10);
    assert.equal(L.failDelay(50), 60);
});
