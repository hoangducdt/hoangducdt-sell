// 6.63: a keyboard layout per app — kbLayout.appRules = [{ app, layout }] (lib/kbrules.js)
const test = require("node:test");
const assert = require("node:assert/strict");
const K = require("../lib/kbrules.js");

const names = ["English (US)", "Vietnamese", "French"];

test("clean: rules with an app and a layout, trimmed, at most 50", () => {
  assert.deepEqual(K.clean([{ app: " kitty ", layout: "English (US)" }, { app: "", layout: "x" }, { app: "a" }, null, "x"]),
    [{ app: "kitty", layout: "English (US)" }]);
  assert.deepEqual(K.clean("nope"), []);
  assert.equal(K.clean(Array.from({ length: 60 }, (_, i) => ({ app: "a" + i, layout: "b" }))).length, 50);
});

test("matches: app id, case ignored, * as a wildcard; nothing else is a pattern", () => {
  assert.ok(K.matches("org.telegram.desktop", "org.Telegram.Desktop"));
  assert.ok(K.matches("org.telegram.*", "org.telegram.desktop"));
  assert.ok(K.matches("*firefox*", "zen-firefox-beta"));
  assert.ok(!K.matches("org.telegram", "org.telegram.desktop"));
  assert.ok(!K.matches("a.c", "abc"));                       // "." is literal
  assert.ok(!K.matches("kitty", ""));
});

test("layoutIndex: by full name, else by its short code (EN, VI…)", () => {
  assert.equal(K.layoutIndex(names, "Vietnamese"), 1);
  assert.equal(K.layoutIndex(names, "french"), 2);
  assert.equal(K.layoutIndex(names, "EN"), 0);
  assert.equal(K.layoutIndex(names, "German"), -1);
  assert.equal(K.layoutIndex([], "EN"), -1);
});

test("decide: the layout to switch to for the window now focused (-1: leave it)", () => {
  const rules = [{ app: "org.telegram.*", layout: "Vietnamese" }, { app: "*", layout: "EN" }];
  assert.equal(K.decide(rules, { app_id: "org.telegram.desktop" }, names, 0), 1);
  assert.equal(K.decide(rules, { app_id: "org.telegram.desktop" }, names, 1), -1);   // already on it
  assert.equal(K.decide(rules, { app_id: "kitty" }, names, 1), 0);                   // first rule that matches
  assert.equal(K.decide([{ app: "kitty", layout: "German" }], { app_id: "kitty" }, names, 0), -1);
  assert.equal(K.decide(rules, null, names, 0), -1);
  assert.equal(K.decide(rules, { app_id: "kitty" }, ["English (US)"], 0), -1);       // one layout: nothing to switch
  assert.equal(K.decide([], { app_id: "kitty" }, names, 0), -1);
});
