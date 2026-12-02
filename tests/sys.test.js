const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("../lib/ddc.js");
const N = require("../lib/nmcli.js");

const DETECT = `Display 1
   I2C bus:          /dev/i2c-6
   DRM connector:    card1-DP-1
   drm_connector_id: 779
   Monitor:          GSM:LG ULTRAWIDE:

Display 2
   I2C bus:          /dev/i2c-8
   DRM connector:    card1-DP-3
   Monitor:          GSM:MP59G:

Invalid display
   I2C bus:          /dev/i2c-9
   DRM connector:    card1-HDMI-A-1
`;

test("parseDetect maps DRM connector to output and bus, skips invalid", () => {
  assert.deepEqual(D.parseDetect(DETECT), [
    { output: "DP-1", bus: 6, model: "LG ULTRAWIDE" },
    { output: "DP-3", bus: 8, model: "MP59G" }
  ]);
  assert.deepEqual(D.parseDetect(""), []);
});

test("parseVcp reads current/max", () => {
  assert.deepEqual(D.parseVcp("VCP 10 C 70 100"), { value: 70, max: 100 });
  assert.equal(D.parseVcp("garbage"), null);
});

test("nmcli splitTerse handles escaped colons and backslashes", () => {
  assert.deepEqual(N.splitTerse(" :Hoang Duc 2.4Ghz:100::68\\:9E\\:29"), [" ", "Hoang Duc 2.4Ghz", "100", "", "68:9E:29"]);
  assert.deepEqual(N.splitTerse("a\\\\b:c"), ["a\\b", "c"]);
});

test("parseWifiList dedupes SSIDs keeping strongest, sorts active then signal", () => {
  const out = [
    " :Home:60:WPA2:AA",
    "*:Office:40:WPA2:BB",
    " :Home:90:WPA2:CC",
    " ::70::DD",
    " :Cafe Đà Lạt:80::EE"
  ].join("\n");
  const l = N.parseWifiList(out);
  assert.deepEqual(l.map(n => n.ssid), ["Office", "Home", "Cafe Đà Lạt"]);
  assert.equal(l[0].active, true);
  assert.equal(l[1].signal, 90);
  assert.equal(l[1].secure, true);
  assert.equal(l[2].secure, false);
});
