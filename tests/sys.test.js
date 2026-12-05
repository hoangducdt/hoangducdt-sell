const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("../lib/ddc.js");
const N = require("../lib/nmcli.js");

const DETECT = `Display 1
   I2C bus:          /dev/i2c-3
   DRM connector:    card0-DP-1
   drm_connector_id: 779
   Monitor:          MKR:Maker WIDE34:

Display 2
   I2C bus:          /dev/i2c-4
   DRM connector:    card0-DP-2
   Monitor:          MKR:View27:

Invalid display
   I2C bus:          /dev/i2c-9
   DRM connector:    card1-HDMI-A-1
`;

test("parseDetect maps DRM connector to output and bus, skips invalid", () => {
  assert.deepEqual(D.parseDetect(DETECT), [
    { output: "DP-1", bus: 3, model: "Maker WIDE34" },
    { output: "DP-2", bus: 4, model: "View27" }
  ]);
  assert.deepEqual(D.parseDetect(""), []);
});

test("parseVcp reads current/max", () => {
  assert.deepEqual(D.parseVcp("VCP 10 C 70 100"), { value: 70, max: 100 });
  assert.equal(D.parseVcp("garbage"), null);
});

test("nmcli splitTerse handles escaped colons and backslashes", () => {
  assert.deepEqual(N.splitTerse(" :Home 2.4Ghz:100::AA\\:BB\\:CC"), [" ", "Home 2.4Ghz", "100", "", "AA:BB:CC"]);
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
