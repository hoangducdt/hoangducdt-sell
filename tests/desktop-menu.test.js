const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const D = require("../lib/dock.js");

const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const span = { edge: "bottom", from: 900, to: 1600, shown: true };

test("the desktop menu joins a bottom dock only while the dock is shown", () => {
    assert.equal(D.menuOnDock(span, 1200, 130), true);
    assert.equal(D.menuOnDock({ ...span, shown: false }, 1200, 130), false);
    assert.equal(D.menuOnDock(span, 771, 130), true);
    assert.equal(D.menuOnDock(span, 770, 130), false);
    assert.equal(D.menuOnDock(span, 1730, 130), false);
    assert.equal(D.menuOnDock({ ...span, edge: "left" }, 1200, 130), false);
    assert.equal(D.menuOnDock(null, 1200, 130), false);
});

test("opening the desktop menu leaves a hidden bar hidden, and keeps no room for it", () => {
    const bar = read("modules/bar/Bar.qml"), menu = read("modules/desktop/DesktopMenu.qml");
    assert.match(bar, /openPanel !== "" && \(ShellState\.openPanel !== "desktopmenu" \|\| ShellState\.barHold === /);
    assert.match(bar, /onRevealedChanged: ShellState\.setBarShown\(/);
    assert.match(menu, /clearBar: win\.barUp/);
    assert.match(menu, /D\.menuOnDock\(/);
    assert.match(menu, /layer: overDock \|\| onBar \? WlrLayer\.Top/);
    assert.match(read("components/EdgePanel.qml"), /clearBottom: e\.bottom && clearBar \?/);
});

test("a panel on a shown bottom bar is drawn in one shape with the bar's groups, as at the top", () => {
    const src = read("components/EdgePanel.qml");
    assert.match(src, /mergeEdge: Theme\.frameOn \|\| !useInsets \? "" : e\.top && clearTop > 0 \? "top" : e\.bottom && clearBottom > 0 && !floating \? "bottom" : ""/);
    assert.match(src, /d: mergeEdge === "top" \? panel\.y \+ panel\.height : height - panel\.y/);
    assert.match(src, /DockJs\.edgeMatrix\(root\.mergeEdge \|\| "top", root\.width, root\.height, 0\)/);
    assert.match(src, /DockJs\.edgePieces\(Edge\.skylineBlur\(/);
    assert.match(src, /full: e\.top && e\.bottom/);
});
