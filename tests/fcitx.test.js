const test = require("node:test");
const assert = require("node:assert/strict");
const F = require("../lib/fcitx.js");

const lotus = `# Mode
Mode="Uinput (Smooth)"
# Input Method
# InputMethod=Telex
# Enable Spell Check Using Dictionary
# SpellCheck=True

# [ModeMenuKey]
# 0=grave
`;

test("fcitx ini: a set value, else the commented default (fcitx5 writes defaults as comments)", () => {
    assert.equal(F.get(lotus, "", "Mode"), "Uinput (Smooth)");
    assert.equal(F.get(lotus, "", "InputMethod"), "Telex");
    assert.equal(F.get(lotus, "", "SpellCheck"), "True");
    assert.equal(F.get(lotus, "", "Missing", "x"), "x");
    assert.equal(F.get(lotus, "ModeMenuKey", "0"), "grave");
});

test("fcitx ini: set replaces a set line, uncomments a default in place, quotes values with spaces, adds a missing key", () => {
    let t = F.set(lotus, "", "InputMethod", "VNI");
    assert.match(t, /# Input Method\nInputMethod=VNI\n/);
    assert.equal(F.get(t, "", "InputMethod"), "VNI");
    t = F.set(t, "", "Mode", "Preedit");
    assert.match(t, /^Mode=Preedit$/m);
    t = F.set(t, "", "Mode", "Uinput (Select)");
    assert.match(t, /^Mode="Uinput \(Select\)"$/m);
    assert.equal(F.get(t, "", "Mode"), "Uinput (Select)");
    t = F.set(t, "", "ModernStyle", "False");
    assert.equal(F.get(t, "", "ModernStyle"), "False");
    assert.ok(t.indexOf("ModernStyle=False") < t.indexOf("[ModeMenuKey]"), "top-level keys stay before the first section");
});

test("fcitx ini: keys inside a section (fcitx5 config: [Hotkey/TriggerKeys] 0=Control+space)", () => {
    const cfg = "# [Hotkey/TriggerKeys]\n# 0=Control+space\n# 1=Zenkaku_Hankaku\n\n# [Behavior]\n# ShowInputMethodInformation=True\n";
    assert.equal(F.get(cfg, "Hotkey/TriggerKeys", "0"), "Control+space");
    let t = F.set(cfg, "Hotkey/TriggerKeys", "0", "Super+space");
    assert.equal(F.get(t, "Hotkey/TriggerKeys", "0"), "Super+space");
    assert.match(t, /^\[Hotkey\/TriggerKeys\]$/m);
    t = F.set(t, "Behavior", "ShowInputMethodInformation", "False");
    assert.equal(F.get(t, "Behavior", "ShowInputMethodInformation"), "False");
    assert.equal(F.get(t, "Hotkey/TriggerKeys", "0"), "Super+space");
});

test("fcitx ini: quick changes build on each other (Fcitx keeps the changed text, not the file being written)", () => {
    const base = "# SpellCheck=True\n# AutoNonVnRestore=True\n";
    let t = F.set(base, "", "SpellCheck", "False");
    t = F.set(t, "", "AutoNonVnRestore", "False");          // the second change starts from the first one's text
    assert.equal(F.get(t, "", "SpellCheck"), "False");
    assert.equal(F.get(t, "", "AutoNonVnRestore"), "False");
    // the service really works that way
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/Fcitx.qml"), "utf8");
    assert.match(src, /lotusText = F\.set\(lotusText,/);
    assert.match(src, /cfgText = F\.set\(cfgText,/);
});

// Left Shift alone toggles the input method (fcitx5's default AltTriggerKeys = Shift_L): typing, a lone
// Shift tap drops Lotus to English mid-word. fcitx5 saves the list in two shapes: a section of keys,
// or "AltTriggerKeys=" under [Hotkey] when emptied.
const globalDefault = `[Hotkey]
# Toggle Input Method
# TriggerKeys=

# [Hotkey/AltTriggerKeys]
# 0=Shift_L
`;
const globalEmptied = `[Hotkey]
# Temporarily Toggle Input Method
AltTriggerKeys=
`;
const globalSet = `[Hotkey/AltTriggerKeys]
0=Shift_L
`;
test("fcitx global: left Shift toggles — default on, emptied off, set back on", () => {
    assert.equal(F.altShift(globalDefault), true);
    assert.equal(F.altShift(globalEmptied), false);
    assert.equal(F.altShift(globalSet), true);
    assert.equal(F.altShift("[Hotkey/AltTriggerKeys]\n0=Shift_R\n"), false);
    assert.equal(F.altShift(""), true);
});
test("fcitx global: setAltShift follows at once in the text, from every shape", () => {
    for (const t of [globalDefault, globalEmptied, globalSet]) {
        assert.equal(F.altShift(F.setAltShift(t, false)), false);
        assert.equal(F.altShift(F.setAltShift(t, true)), true);
        assert.equal(F.altShift(F.setAltShift(F.setAltShift(t, false), true)), true);
        assert.equal(F.altShift(F.setAltShift(F.setAltShift(t, true), false)), false);
    }
    assert.deepEqual(F.altShiftValue(true), { Hotkey: { AltTriggerKeys: { 0: "Shift_L" } } });
    assert.deepEqual(F.altShiftValue(false), { Hotkey: { AltTriggerKeys: {} } });
});
