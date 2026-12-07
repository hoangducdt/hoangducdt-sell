// The bar's frosted groups are blurred in the shape they are drawn with (the "edge" style: square
// corners on the screen edge + concave fillets): a one-radius rounded rect left the square corners and
// the fillets unblurred — each group showed as two parts (user report 2026-12-06).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");

test("bar group blur: the group's own corner radii and its fillets (square minus circle)", () => {
    const bar = read("modules/bar/Bar.qml");
    const region = bar.slice(bar.indexOf("id: pillBlur"), bar.indexOf("// Frame"));
    for (const g of ["leftGroup", "centerGroup", "rightGroup"]) assert.match(region, new RegExp("GroupBlur \\{ group: content\\." + g));
    assert.doesNotMatch(region, /\bradius:/, "no single radius for a group");
    const gb = read("modules/bar/GroupBlur.qml");
    for (const c of ["topLeft", "topRight", "bottomLeft", "bottomRight"]) assert.match(gb, new RegExp(c + "Radius: attached \\? \\(group\\?\\." + c + "Radius"));
    // every fillet a group can have (2 inner + 2 at the screen's sides)
    assert.equal((gb.match(/item: gb\.fillets\[\d\] \?\? null; Region \{ item: gb\.fillets\[\d\]\?\.circle \?\? null; shape: RegionShape\.Ellipse; intersection: Intersection\.Subtract/g) || []).length, 4);
    const content = read("modules/bar/BarContent.qml");
    assert.match(content, /readonly property var fillets:/);
    assert.equal((content.match(/^\s+Fillet \{/gm) || []).length, 2, "fillets come from the two Repeaters fillets reads");
    assert.match(read("modules/bar/Fillet.qml"), /readonly property Item circle: circ/);
});
