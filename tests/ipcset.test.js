const test = require("node:test");
const assert = require("node:assert/strict");
const I = require("../lib/ipcset.js");

test("JSON with spaces (one argument) is taken whole", () => {
    assert.deepEqual(I.parseValue('[1, "a b", {"c": 2}]', [0]), { ok: true, value: [1, "a b", { c: 2 }] });
    assert.deepEqual(I.parseValue('"left"', "top"), { ok: true, value: "left" });
    assert.deepEqual(I.parseValue("null", 4), { ok: true, value: null });
    assert.deepEqual(I.parseValue("12", null), { ok: true, value: 12 });       // unset → anything
});

test("a cut-off or unparsable value is an error that says how to pass it", () => {
    const r = I.parseValue("[1,", []);
    assert.equal(r.ok, false);
    assert.match(r.error, /invalid JSON/);
    assert.match(r.error, /one quoted argument/);
});

test("a list can't become an object (or the other way), nor a scalar a list", () => {
    const a = I.parseValue('{"0": {"id": "clock"}}', [{ id: "clock" }]);
    assert.equal(a.ok, false);
    assert.match(a.error, /expects a list/);
    assert.equal(I.parseValue("[1]", { a: 1 }).ok, false);
    assert.match(I.parseValue("[1]", { a: 1 }).error, /expects an object/);
    assert.equal(I.parseValue("[1]", "top").ok, false);
    assert.equal(I.parseValue('{"a":1}', 3).ok, false);
});

// qs ipc (CLI11) splits an argument that STARTS with "[" into a list → "Too many arguments" before it
// reaches us (audit 3 R4#3). A leading space keeps it one string; JSON.parse ignores the space.
test("a list value is shown with a leading space (qs ipc would split '[…'), and parses with it", () => {
    assert.deepEqual(I.parseValue(" [1, 2]", [0]), { ok: true, value: [1, 2] });
    const hint = I.parseValue("[1,", []).error;
    assert.doesNotMatch(hint, /'\[/, "the hint must not suggest '[…' (qs ipc splits it)");
    assert.match(hint, /' \[/);
    const fs = require("node:fs"), path = require("node:path");
    for (const f of ["README.md", "README.En.md", "README.Zh.md"]) {
        const bad = fs.readFileSync(path.join(__dirname, "..", f), "utf8").split("\n")
            .filter(l => /ipc call config set \S+ (['"])(\[|\$\()/.test(l));
        assert.deepEqual(bad, [], f + ": a config set example whose value starts with [ or $( (needs a leading space)");
    }
});

test("config set: a key the shell doesn't know, or a value of another kind, is refused; free-form places stay open (audit 3 R4#6)", () => {
    const S = require("../lib/ipcset.js"), { DEFAULTS } = require("../lib/defaults.js");
    assert.equal(S.checkKey("bar.position", "left", DEFAULTS), "");
    assert.match(S.checkKey("bar.positon", "left", DEFAULTS), /unknown setting: bar\.positon/);
    assert.match(S.checkKey("nonsense", 1, DEFAULTS), /unknown setting/);
    assert.match(S.checkKey("dock.iconSize", "big", DEFAULTS), /expects a number/);
    assert.match(S.checkKey("bar.enabled", "yes", DEFAULTS), /expects true \/ false/);
    assert.equal(S.checkKey("dock.iconSize", null, DEFAULTS), "");                           // reset
    for (const k of ["wallpaper.fitPerScreen.DP-1", "bar.perScreen.Maker X 1.thickness", "appearance.userThemes.mine", "desktop.widgets", "niri.input.touchpad", "time.hour12", "appearance.transparency", "ai.providers.ollama.model"])
        assert.equal(S.checkKey(k, k.endsWith("model") ? "m" : 1, DEFAULTS), "", k);
    assert.match(S.checkKey("bar..x", 1, DEFAULTS), /not a setting path/);
});

// audit 10 R4#7: Settings writes bar.clock.dateStyle, but it wasn't in DEFAULTS — `config set` refused it
test("bar.clock.dateStyle is a known setting", () => {
    const S = require("../lib/ipcset.js"), { DEFAULTS } = require("../lib/defaults.js"), SC = require("../lib/screencfg.js");
    assert.equal(S.checkKey("bar.clock.dateStyle", "vi-long", DEFAULTS), "");
    assert.equal(DEFAULTS.bar.clock.dateStyle, "", "empty: the rule of lib/screencfg.js dateStyle");
    assert.equal(SC.dateStyle({ bar: { clock: { dateStyle: "" } } }, "", []), "en", "empty reads as not set");
});

// audit 10 R4#9: desktop.clock / weather / visualiser .enabled shape only the first widget layout —
// once desktop.widgets exists, `config set` said "ok" and nothing changed
test("a legacy desktop.<widget>.enabled is refused once desktop.widgets exists", () => {
    const S = require("../lib/ipcset.js"), { DEFAULTS } = require("../lib/defaults.js");
    const withWidgets = p => p === "desktop.widgets" ? [{ id: "clock" }] : null, without = () => null;
    for (const k of ["desktop.clock.enabled", "desktop.clock.face", "desktop.weather.enabled", "desktop.visualiser.enabled"]) {
        assert.match(S.checkKey(k, k.endsWith("face") ? "big" : false, DEFAULTS, withWidgets), /obsolete.*desktop\.widgets/, k);
        assert.equal(S.checkKey(k, k.endsWith("face") ? "big" : false, DEFAULTS, without), "", k + " (before the first layout)");
    }
    assert.equal(S.checkKey("desktop.visualiser.bars", 200, DEFAULTS, withWidgets), "", "bars is still read (Cava)");
    assert.match(require("node:fs").readFileSync(require("node:path").join(__dirname, "../shell.qml"), "utf8"), /IpcSet\.checkKey\(path, r\.value, Defaults\.DEFAULTS, p => Config\.get\(p, null\)\)/);
});
