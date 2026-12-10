const test = require("node:test");
const assert = require("node:assert/strict");
const H = require("../lib/hotspots.js");

test("only configured spots are active", () => {
  assert.deepEqual(H.active({ topLeft: "overview", top: "", left: "launcher" }, {}).map(s => s.key), ["topLeft", "left"]);
});

test("edge midpoints are off on the bar's or the dock's edge; corners stay", () => {
  const hot = { topLeft: "overview", top: "launcher", bottom: "ai", left: "dashboard", right: "session" };
  const a = H.active(hot, { barEdge: "top", dockEdge: "bottom", dockOn: true }).map(s => s.key);
  assert.deepEqual(a, ["topLeft", "left", "right"]);
  const b = H.active(hot, { barEdge: "left", dockEdge: "bottom", dockOn: false }).map(s => s.key);
  assert.deepEqual(b, ["topLeft", "top", "bottom", "right"]);
});

test("spot geometry: corners anchor two edges, midpoints one edge and are centred", () => {
  const s = H.active({ bottomRight: "x", top: "y" }, {});
  assert.deepEqual(s.find(x => x.key === "bottomRight").anchors, { top: false, bottom: true, left: false, right: true });
  const t = s.find(x => x.key === "top");
  assert.deepEqual(t.anchors, { top: true, bottom: false, left: false, right: false });
  assert.equal(t.horizontal, true);
});

test("niri's own top-left hot corner is turned off in the layout fragment", () => {
  const N = require("../lib/niriconf.js");
  assert.match(N.layoutKdl({ hotCornersOff: true }), /gestures \{\n    hot-corners \{\n        off\n    \}\n\}/);
  assert.doesNotMatch(N.layoutKdl({}) || "", /hot-corners/);
});
