const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../lib/session.js");

test("first press arms, quick second press is ignored, later second press confirms", () => {
  let st = S.initial();
  let r = S.press(st, "poweroff", 1000, false);
  assert.equal(r.action, null);
  assert.equal(r.state.armed, "poweroff");
  r = S.press(r.state, "poweroff", 1200, false); // double-click / key repeat window
  assert.equal(r.action, null);
  r = S.press(r.state, "poweroff", 1700, false);
  assert.equal(r.action, "poweroff");
});

test("auto-repeat key events never arm or confirm", () => {
  const armed = S.press(S.initial(), "reboot", 0, false).state;
  const r = S.press(armed, "reboot", 5000, true);
  assert.equal(r.action, null);
  assert.equal(r.state, armed);
});

test("pressing a different action re-arms instead of confirming", () => {
  const armed = S.press(S.initial(), "reboot", 0, false).state;
  const r = S.press(armed, "poweroff", 2000, false);
  assert.equal(r.action, null);
  assert.equal(r.state.armed, "poweroff");
});

test("arming expires", () => {
  const armed = S.press(S.initial(), "reboot", 0, false).state;
  const r = S.press(armed, "reboot", S.ARM_TIMEOUT + 1, false);
  assert.equal(r.action, null);
  assert.equal(r.state.armed, "reboot"); // re-armed
});
