const test = require("node:test");
const assert = require("node:assert/strict");
const { DEFAULTS } = require("../lib/defaults.js");

test("bar: settings and power buttons are off by default (both live in the control centre)", () => {
  const right = DEFAULTS.bar.modules.right;
  assert.ok(!right.includes("settings") && !right.includes("power"));
  assert.ok(right.includes("control"));
});

// 4.7 LOW (R4): a config.json that exists but can't be read (permissions, a directory) refused
// writes without saying why: Settings' red strip had no text
test("Config: a read error other than a missing file sets errorText", () => {
    const qml = require("node:fs").readFileSync(require("node:path").join(__dirname, "../config/Config.qml"), "utf8");
    const branch = qml.slice(qml.indexOf("onLoadFailed"), qml.indexOf("onLoadFailed") + 600);
    assert.match(branch, /root\.errorText = /);
});
