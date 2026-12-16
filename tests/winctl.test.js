const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../lib/winctl.js");

test("buttons: known ids in the fixed order, defaults when unset", () => {
    assert.deepEqual(W.buttons(undefined), ["float", "fullscreen", "close"]);
    assert.deepEqual(W.buttons({ close: false }), ["float", "fullscreen"]);
    assert.deepEqual(W.buttons({ maximize: true, float: false }), ["maximize", "fullscreen", "close"]);
    assert.deepEqual(W.buttons({ float: false, fullscreen: false, close: false }), []);
    assert.deepEqual(W.buttons("x"), ["float", "fullscreen", "close"]);
});

test("argv: niri actions on the given window", () => {
    assert.deepEqual(W.argv("close", 7), ["close-window", "--id", "7"]);
    assert.deepEqual(W.argv("fullscreen", 7), ["fullscreen-window", "--id", "7"]);
    assert.deepEqual(W.argv("float", 7), ["toggle-window-floating", "--id", "7"]);
    assert.deepEqual(W.argv("maximize", 7), ["maximize-column"]);
    assert.deepEqual(W.argv("nope", 7), []);
    assert.deepEqual(W.argv("close", undefined), []);
});

test("icon / on: the state the button shows", () => {
    assert.equal(W.icon("float", { is_floating: true }, false), "view_column");
    assert.equal(W.icon("float", { is_floating: false }, false), "picture_in_picture");
    assert.equal(W.icon("fullscreen", {}, true), "fullscreen_exit");
    assert.equal(W.icon("fullscreen", {}, false), "fullscreen");
    assert.equal(W.icon("close", {}, false), "close");
    assert.equal(W.on("float", { is_floating: true }, false), true);
    assert.equal(W.on("fullscreen", {}, true), true);
    assert.equal(W.on("close", {}, true), false);
});
