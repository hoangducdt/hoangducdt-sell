// 6.52: Quick Settings tiles — shown / hidden, in the user's order (syspanel.tiles { order, hidden }).
const test = require("node:test");
const assert = require("node:assert/strict");
const Q = require("../lib/qstiles.js");

const IDS = ["wifi", "bluetooth", "dnd", "location"];

test("order: the user's order first (known ids, once), then new tiles in the default order; hidden left out", () => {
    assert.deepEqual(Q.order(null, IDS), IDS);
    assert.deepEqual(Q.order({ order: ["dnd", "gone", "wifi", "dnd"] }, IDS), ["dnd", "wifi", "bluetooth", "location"]);
    assert.deepEqual(Q.order({ order: ["dnd"], hidden: ["wifi"] }, IDS), ["dnd", "bluetooth", "location"]);
    assert.deepEqual(Q.order({ hidden: "x" }, IDS), IDS);
});

test("all: every tile in order with its hidden flag (for Settings)", () => {
    assert.deepEqual(Q.all({ order: ["dnd"], hidden: ["wifi"] }, IDS),
        [{ id: "dnd", hidden: false }, { id: "wifi", hidden: true }, { id: "bluetooth", hidden: false }, { id: "location", hidden: false }]);
});

test("move / toggle → a new config (the old one untouched)", () => {
    const c = { order: ["dnd"], hidden: [] };
    assert.deepEqual(Q.move(c, IDS, "wifi", -1).order, ["wifi", "dnd", "bluetooth", "location"]);
    assert.deepEqual(Q.move(c, IDS, "dnd", -1).order, ["dnd", "wifi", "bluetooth", "location"], "first stays first");
    assert.deepEqual(Q.move(c, IDS, "location", 1).order, ["dnd", "wifi", "bluetooth", "location"]);
    assert.deepEqual(c.order, ["dnd"]);
    assert.deepEqual(Q.toggle(c, "wifi").hidden, ["wifi"]);
    assert.deepEqual(Q.toggle({ hidden: ["wifi"] }, "wifi").hidden, []);
});
