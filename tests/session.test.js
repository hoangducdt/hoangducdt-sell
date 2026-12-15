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

// 6.13: the extra power actions — what logind allows, the boot loader's entries
const CAPS = 'CanHibernate=s "yes"\nCanHybridSleep=s "na"\nCanRebootToFirmwareSetup=s "challenge"\n--entries\n' +
    "arch.conf\narch-lts.conf\nauto-windows\nauto-reboot-to-firmware-setup\nNo such thing: x\n";

test("parseCaps: yes / challenge allowed, no / na not; entries one per line (words with spaces dropped)", () => {
    assert.deepEqual(S.parseCaps(CAPS), { hibernate: true, hybridSleep: false, firmware: true,
        entries: ["arch.conf", "arch-lts.conf", "auto-windows", "auto-reboot-to-firmware-setup"] });
    assert.deepEqual(S.parseCaps(""), { hibernate: false, hybridSleep: false, firmware: false, entries: [] });
});

test("extraActions: only what is allowed; boot entries named, the firmware entry not twice", () => {
    const a = S.extraActions(S.parseCaps(CAPS));
    assert.deepEqual(a.map(x => x.id), ["hibernate", "firmware", "boot:arch.conf", "boot:arch-lts.conf", "boot:auto-windows"]);
    assert.deepEqual(a.find(x => x.id === "hibernate").cmd, ["systemctl", "hibernate"]);
    assert.deepEqual(a.find(x => x.id === "firmware").cmd, ["systemctl", "reboot", "--firmware-setup"]);
    assert.deepEqual(a.find(x => x.id === "boot:arch-lts.conf").cmd, ["systemctl", "reboot", "--boot-loader-entry=arch-lts.conf"]);
    assert.equal(a.find(x => x.id === "boot:arch-lts.conf").name, "arch-lts");
    assert.equal(a.find(x => x.id === "boot:auto-windows").name, "Windows");
});
