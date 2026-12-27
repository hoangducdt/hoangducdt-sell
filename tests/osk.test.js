const test = require("node:test");
const assert = require("node:assert/strict");
const O = require("../lib/osk.js");

test("layout: rows of keys, each with a label and what it sends; letters a–z all there", () => {
    assert.ok(O.ROWS.length >= 5);
    const letters = O.ROWS.flat().filter(k => /^[a-z]$/.test(k.c || "")).map(k => k.c).sort().join("");
    assert.equal(letters, "abcdefghijklmnopqrstuvwxyz");
    for (const k of O.ROWS.flat()) assert.ok(k.c || k.k || k.mod, JSON.stringify(k));
});

test("argv: a character is typed (shifted when Shift / Caps); a named key with -k; held modifiers with -M/-m", () => {
    const st = O.initial();
    assert.deepEqual(O.argv({ c: "a" }, st), ["wtype", "--", "a"]);
    assert.deepEqual(O.argv({ c: "a" }, Object.assign(O.initial(), { shift: true })), ["wtype", "--", "A"]);
    assert.deepEqual(O.argv({ c: "1", s: "!" }, Object.assign(O.initial(), { shift: true })), ["wtype", "--", "!"]);
    assert.deepEqual(O.argv({ c: "a" }, Object.assign(O.initial(), { caps: true })), ["wtype", "--", "A"]);
    assert.deepEqual(O.argv({ k: "BackSpace" }, st), ["wtype", "-k", "BackSpace"]);
    assert.deepEqual(O.argv({ c: "c" }, Object.assign(O.initial(), { ctrl: true })), ["wtype", "-M", "ctrl", "-k", "c", "-m", "ctrl"]);
    assert.deepEqual(O.argv({ k: "Tab" }, Object.assign(O.initial(), { alt: true, shift: true })),
        ["wtype", "-M", "shift", "-M", "alt", "-k", "Tab", "-m", "alt", "-m", "shift"]);
    assert.deepEqual(O.argv({ c: "-" }, st), ["wtype", "--", "-"], "a dash is text, not an option");
    assert.equal(O.argv({ mod: "shift" }, st), null);
});

test("press: a modifier toggles; any other key clears the one-shot modifiers (Caps stays)", () => {
    let st = O.press(O.initial(), { mod: "shift" });
    assert.equal(st.shift, true);
    st = O.press(st, { mod: "ctrl" });
    st = O.press(st, { c: "a" });
    assert.deepEqual([st.shift, st.ctrl], [false, false]);
    st = O.press(O.press(O.initial(), { mod: "caps" }), { c: "a" });
    assert.equal(st.caps, true);
    assert.equal(O.press(O.press(O.initial(), { mod: "shift" }), { mod: "shift" }).shift, false);
});

test("edit: the same keys as text for a field of the shell itself", () => {
    const st = O.initial(), shift = Object.assign(O.initial(), { shift: true });
    assert.deepEqual(O.edit({ c: "a" }, shift), { insert: "A", act: "" });
    assert.deepEqual(O.edit({ c: " " }, st), { insert: " ", act: "" });
    assert.deepEqual(O.edit({ k: "BackSpace" }, st), { insert: "", act: "erase" });
    assert.deepEqual(O.edit({ k: "Return" }, st), { insert: "", act: "accept" });
    assert.deepEqual(O.edit({ c: "a" }, Object.assign(O.initial(), { ctrl: true })), { insert: "", act: "" });
    assert.deepEqual(O.edit({ mod: "shift" }, st), { insert: "", act: "" });
});
