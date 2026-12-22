const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const B = require("../lib/binds.js");
const O = require("../lib/outputs.js");

test("parseBinds reads key + readable action, skips comments", () => {
  const kdl = `binds {
    // comment Mod+X { spawn "nope"; }
    Mod+S       { spawn "qs" "-c" "sell" "ipc" "call" "shell" "toggle" "syspanel"; }
    XF86AudioMute allow-when-locked=true { spawn "qs" "-c" "sell" "ipc" "call" "audio" "mute"; }
    Mod+Return { spawn "kitty"; }
    Mod+Q { close-window; }
}`;
  assert.deepEqual(B.parseBinds(kdl), [
    { key: "Mod+S", action: "shell toggle syspanel" },
    { key: "XF86AudioMute", action: "audio mute" },
    { key: "Mod+Return", action: "spawn kitty" },
    { key: "Mod+Q", action: "close-window" }
  ]);
});

test("modeString formats niri mode", () => {
  assert.equal(O.modeString({ width: 2560, height: 1080, refresh_rate: 99943 }), "2560x1080@99.943");
});

test("toKdl builds output blocks", () => {
  const k = O.toKdl([{ name: "DP-1", mode: "2560x1080@99.943", scale: 1, x: 0, y: 0, vrr: true }, { name: "DP-3", mode: "1920x1080@74.973", scale: 1.25, x: 2560, y: 0, vrr: false }], "", require("../lib/kdl.js"));
  assert.match(k, /output "DP-1" \{/);
  assert.match(k, /mode "2560x1080@99\.943"/);
  assert.match(k, /scale 1\.25/);
  assert.match(k, /position x=2560 y=0/);
  assert.match(k, /variable-refresh-rate/);
});

test("toKdl output validates with niri", { skip: spawnSync("which", ["niri"]).status !== 0 }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sell-out-"));
  const f = path.join(dir, "c.kdl");
  fs.writeFileSync(f, O.toKdl([{ name: "DP-1", mode: "2560x1080@99.943", scale: 1, x: 0, y: 0, vrr: true }], "", require("../lib/kdl.js")));
  const r = spawnSync("niri", ["validate", "-c", f], { encoding: "utf8" });
  fs.rmSync(dir, { recursive: true });
  assert.equal(r.status, 0, r.stderr);
});

test("toKdl writes off for disabled outputs", () => {
  const k = O.toKdl([{ name: "eDP-1", off: true }], "", require("../lib/kdl.js"));
  assert.match(k, /output "eDP-1" \{\n {4}off\n\}/);
  assert.doesNotMatch(k, /eDP-1[\s\S]*scale/);
});
