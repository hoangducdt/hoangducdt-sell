const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../lib/barmods.js");
const fs = require("node:fs");
const path = require("node:path");

const g = { left: ["a", "b"], center: ["c"], right: ["d", "e", "f"] };

test("moveModule across groups inserts at the index", () => {
    assert.deepEqual(B.moveModule(g, "a", "right", 1), { left: ["b"], center: ["c"], right: ["d", "a", "e", "f"] });
    assert.deepEqual(B.moveModule(g, "f", "left", 0), { left: ["f", "a", "b"], center: ["c"], right: ["d", "e"] });
    assert.deepEqual(B.moveModule(g, "c", "left", 99), { left: ["a", "b", "c"], center: [], right: ["d", "e", "f"] });
});

test("moveModule within a group accounts for the removed slot", () => {
    assert.deepEqual(B.moveModule(g, "d", "right", 3).right, ["e", "f", "d"]);
    assert.deepEqual(B.moveModule(g, "f", "right", 0).right, ["f", "d", "e"]);
    assert.deepEqual(B.moveModule(g, "d", "right", 1).right, ["d", "e", "f"]);   // dropped on itself
    assert.deepEqual(B.moveModule(g, "d", "right", 2).right, ["e", "d", "f"]);
});

test("moveModule adds a new module and ignores bad input", () => {
    assert.deepEqual(B.moveModule(g, "z", "center", 0).center, ["z", "c"]);
    assert.deepEqual(B.moveModule(g, "a", "nowhere", 0), g);
    assert.deepEqual(B.moveModule(undefined, "a", "left", 0), { left: ["a"], center: [], right: [] });
});

test("insertIndex: slot under the pointer in a wrapping flow of chips", () => {
    // row 0: three chips at y 0..34, row 1: two chips at y 40..74
    const r = [{ x: 0, y: 0, w: 100, h: 34 }, { x: 110, y: 0, w: 100, h: 34 }, { x: 220, y: 0, w: 100, h: 34 },
               { x: 0, y: 40, w: 100, h: 34 }, { x: 110, y: 40, w: 100, h: 34 }];
    assert.equal(B.insertIndex(r, 10, 10), 0);      // left half of the first chip
    assert.equal(B.insertIndex(r, 60, 10), 1);      // right half → after it
    assert.equal(B.insertIndex(r, 400, 10), 3);     // past the end of row 0 → before row 1's first
    assert.equal(B.insertIndex(r, 5, 50), 3);
    assert.equal(B.insertIndex(r, 170, 50), 5);     // right half of the last chip
    assert.equal(B.insertIndex(r, 500, 60), 5);
    assert.equal(B.insertIndex(r, 10, -20), 0);     // above everything
    assert.equal(B.insertIndex(r, 10, 200), 5);     // below everything
    assert.equal(B.insertIndex([], 10, 10), 0);
});

test("dropMarker: where the insertion line is drawn for a slot", () => {
    const r = [{ x: 0, y: 0, w: 100, h: 34 }, { x: 110, y: 0, w: 100, h: 34 }, { x: 0, y: 40, w: 100, h: 34 }];
    assert.deepEqual(B.dropMarker(r, 0, 6), { x: -3, y: 0, h: 34 });
    assert.deepEqual(B.dropMarker(r, 1, 6), { x: 107, y: 0, h: 34 });
    assert.deepEqual(B.dropMarker(r, 3, 6), { x: 103, y: 40, h: 34 });  // after the last chip
    assert.deepEqual(B.dropMarker([], 0, 6), { x: 0, y: 0, h: 34 });
});

// A bar module's HoverOpen was an Item stacked over the module (anchors.fill): it took every hover
// event from the module's MouseArea, so a press set containsMouse and nothing ever cleared it — the
// tooltip stayed up for good. Its handler sits on the module; tooltips / tint read a HoverHandler.
test("hover: HoverOpen does not cover its module; tooltips follow a HoverHandler, not containsMouse", () => {
    const rd = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
    const ho = rd("modules/bar/HoverOpen.qml");
    assert.doesNotMatch(ho, /^\s*anchors\.fill/m);
    assert.match(ho, /HoverHandler\s*\{[^}]*parent:\s*root\.parent/);
    assert.match(rd("components/StateLayer.qml"), /readonly property bool hovered: hh\.hovered[\s\S]*HoverHandler \{ id: hh/);
    for (const f of ["components/IconButton.qml", "components/Chip.qml"])
        assert.match(rd(f), /Tooltip \{[^\n]*hovered: hover\.hovered \}/, f);
});
