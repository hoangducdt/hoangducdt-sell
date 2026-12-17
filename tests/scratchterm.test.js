// 6.25: drop-down terminal — kitty's quick-access-terminal kitten (layer-shell panel; niri: fully
// supported per kitty's panel compatibility table), toggled from IPC or a hot corner.
const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../lib/scratchterm.js");

test("settings: clamped, defaults for anything odd", () => {
    assert.deepEqual(T.settings(undefined), { edge: "top", lines: 25, opacity: 90, hideOnFocusLoss: false });
    assert.deepEqual(T.settings({ edge: "bottom", lines: 200, opacity: 10, hideOnFocusLoss: true }), { edge: "bottom", lines: 60, opacity: 50, hideOnFocusLoss: true });
    assert.deepEqual(T.settings({ edge: "left;x", lines: "abc", opacity: "100", hideOnFocusLoss: "yes" }), { edge: "top", lines: 25, opacity: 100, hideOnFocusLoss: false });
    assert.equal(T.settings({ lines: 3 }).lines, 5);
});

test("argv: kitten quick-access-terminal with the options (each -o name=value)", () => {
    assert.deepEqual(T.argv({ edge: "bottom", lines: 30, opacity: 85, hideOnFocusLoss: true }),
        ["kitten", "quick-access-terminal", "--detach", "-o", "edge=bottom", "-o", "lines=30", "-o", "background_opacity=0.85", "-o", "hide_on_focus_loss=yes"]);
    assert.deepEqual(T.argv(undefined).slice(3), ["-o", "edge=top", "-o", "lines=25", "-o", "background_opacity=0.9", "-o", "hide_on_focus_loss=no"]);
});

test("missing: exit 127 (kitten not installed) or an unknown-kitten error means kitty is missing / too old", () => {
    assert.equal(T.missing(127, ""), true);
    assert.equal(T.missing(1, "Unknown kitten: quick-access-terminal"), true);
    assert.equal(T.missing(1, "No kitten named quick_access_terminal"), true);
    assert.equal(T.missing(0, ""), false);
    assert.equal(T.missing(1, "some other error"), false);
});
