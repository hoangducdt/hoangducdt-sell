const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const X = require("../lib/xkbopts.js");

test("get / set touch one group only and keep options the shell does not know", () => {
    let o = "grp:alt_shift_toggle,eurosign:e,ctrl:nocaps";
    assert.equal(X.get(o, "switchKey"), "grp:alt_shift_toggle");
    assert.equal(X.get(o, "caps"), "ctrl:nocaps");
    o = X.set(o, "compose", "compose:ralt");
    assert.equal(o, "grp:alt_shift_toggle,eurosign:e,ctrl:nocaps,compose:ralt");
    assert.equal(X.set(o, "switchKey", ""), "eurosign:e,ctrl:nocaps,compose:ralt");
    assert.equal(X.set("", "caps", ""), "");
});

test("Caps Lock has one job: choosing it in one group frees it in the others, unknown options stay", () => {
    assert.equal(X.set("grp:caps_toggle,compose:ralt", "caps", "caps:escape"), "compose:ralt,caps:escape");
    assert.equal(X.set("ctrl:nocaps,altwin:swap_alt_win", "compose", "compose:caps"), "altwin:swap_alt_win,compose:caps");
    assert.equal(X.set("shift:both_capslock,ctrl:nocaps", "switchKey", "grp:caps_toggle"), "shift:both_capslock,grp:caps_toggle");
});

test("variants follow their layout by position", () => {
    assert.equal(X.setVariant("us,fr", "", 1, "bepo"), ",bepo");
    assert.equal(X.setVariant("us,fr", ",bepo", 0, "intl"), "intl,bepo");
    assert.equal(X.setVariant("us,fr", ",bepo", 1, ""), "");
    assert.equal(X.keepVariants("us,fr", "intl,bepo", "us,de"), "intl,");
    assert.equal(X.keepVariants("us", "intl", "fr"), "");
    assert.equal(X.variantAt("intl", 3), "");
});

test("parseVariants reads the xkb rules list", () => {
    const v = X.parseVariants("! layout\n  us  English (US)\n! variant\n  intl            us: English (US, intl., with dead keys)\n  bepo            fr: French (BEPO)\n! option\n  grp us: x\n");
    assert.deepEqual(v.us, [{ value: "intl", label: "English (US, intl., with dead keys)" }]);
    assert.deepEqual(Object.keys(v), ["us", "fr"]);
});

test("every option offered exists in this system's xkb rules", { skip: !fs.existsSync("/usr/share/X11/xkb/rules/evdev.lst") }, () => {
    const lst = fs.readFileSync("/usr/share/X11/xkb/rules/evdev.lst", "utf8");
    for (const g in X.GROUPS) for (const o of X.GROUPS[g]) if (o.value) assert.ok(new RegExp("^\\s+" + o.value + "\\s", "m").test(lst), o.value);
});
