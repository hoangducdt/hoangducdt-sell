const test = require("node:test");
const assert = require("node:assert/strict");
const { DEFAULTS } = require("../lib/defaults.js");

test("bar: settings and power buttons are off by default (both live in the control centre)", () => {
  const right = DEFAULTS.bar.modules.right;
  assert.ok(!right.includes("settings") && !right.includes("power"));
  assert.ok(right.includes("control"));
});
