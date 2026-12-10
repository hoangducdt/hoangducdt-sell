const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const src = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

// 4.7 LOW (giám sát A): with the screens off (idle) nobody sees the gauges or the lock OSD, but
// SysInfo kept reading /proc and nvidia-smi every 2 s and Locks the LEDs every 400 ms.
test("Idle exposes screensOff (the idle screen-off monitor fired)", () => {
  assert.match(src("services/Idle.qml"), /readonly property bool screensOff: offMon\.enabled && offMon\.isIdle/);
});
test("SysInfo's timer and nvidia-smi stream stop while the screens are off", () => {
  const s = src("services/SysInfo.qml");
  assert.match(s, /interval: Sys\.period\(root\.holders\)\s+running: root\.users > 0 && !Idle\.screensOff/);
  assert.match(s, /id: nvStream\s+running: root\.needGpu && Sys\.nvidiaStream\(root\.probe\) && !Idle\.screensOff/);
});
test("Locks' LED poll stops while the screens are off", () => {
  assert.match(src("services/Locks.qml"), /interval: L\.pollInterval\(inputIdle\.isIdle\)\s+repeat: true\s+running: root\.wanted && root\.paths\.length > 0 && !Idle\.screensOff/);
});
