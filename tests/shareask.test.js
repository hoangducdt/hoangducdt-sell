const test = require("node:test");
const assert = require("node:assert");
const S = require("../lib/shareask.js");

const cast = extra => JSON.stringify({ mode: "cast", app: "firefox", sources: [{ key: "mDP-1", kind: 1, app: "DP-1", title: "LG" }, { key: "w7", kind: 2, app: "kitty", title: "sh" }, { key: "", kind: 2 }, { key: "x", kind: 9 }, null], ...extra });

test("share request: broken text and unknown kinds are dropped", () => {
    for (const bad of ["", "{", "null", "[]", '{"mode":"other"}']) assert.equal(S.request(bad), null);
    const a = S.request(cast({ keep: true }));
    assert.deepEqual(a.sources.map(s => s.key), ["mDP-1", "w7"]);
    assert.equal(a.keep, true);
    assert.equal(a.multiple, false);
    assert.equal(a.area, false);
    assert.equal(S.request('{"mode":"shot","area":true}').area, true);
    assert.deepEqual(S.ofKind(a, S.WINDOW).map(s => s.key), ["w7"]);
    assert.deepEqual(S.ofKind(null, S.WINDOW), []);
});

test("share choice: one by default, several when the app takes several, nothing chosen in advance when there is a choice", () => {
    assert.deepEqual(S.toggle(["a"], "b", false), ["b"]);
    assert.deepEqual(S.toggle(["a"], "b", true), ["a", "b"]);
    assert.deepEqual(S.toggle(["a", "b"], "a", true), ["b"]);
    const a = S.request(cast());
    assert.deepEqual(S.first(a), []);
    assert.equal(S.ready(a, []), false);
    assert.equal(S.ready(a, ["w7"]), true);
    assert.equal(S.ready(null, ["w7"]), false);
    assert.equal(S.ready(S.request('{"mode":"wallpaper","image":"/a.png"}'), []), true);
    assert.deepEqual(S.first(S.request('{"mode":"shot"}')), ["all"]);
    assert.deepEqual(S.first(S.request('{"mode":"cast","sources":[{"key":"mA","kind":1}]}')), ["mA"]);
});

test("the app that asks is found by its id, whatever the case, or by its window class", () => {
    const list = [{ id: "org.x.Other", startupClass: "Kitty" }, { id: "Firefox" }, { id: "firefox" }];
    assert.equal(S.entryOf("firefox", list), list[2]);
    assert.equal(S.entryOf("FIREFOX", list), list[1]);
    assert.equal(S.entryOf("kitty", list), list[0]);
    assert.equal(S.entryOf("none", list), null);
    assert.equal(S.entryOf("", [{ id: "" }]), null);
});

test("share answer: what sell-files reads back; niri's switchable target is recognised", () => {
    assert.equal(S.answer(["w7"], true), '{"keys":["w7"],"keep":true}');
    assert.equal(S.answer([], undefined), '{"keys":[],"keep":false}');
    assert.ok(S.isTarget({ kind: 2, app: "rs.bxt.niri" }));
    assert.ok(!S.isTarget({ kind: 1, app: "rs.bxt.niri" }));
});
