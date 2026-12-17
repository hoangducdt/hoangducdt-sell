"use strict";
// 6.93: sliders always on the bar — volume, mic, screen brightness, keyboard backlight
const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../lib/barslider.js");

test("KINDS: the four bar modules, each with an icon and a label", () => {
    assert.deepEqual(Object.keys(S.KINDS), ["slider-volume", "slider-mic", "slider-brightness", "slider-kbd"]);
    for (const k of Object.values(S.KINDS)) assert.ok(k.icon && k.label && k.kind);
});

test("fracAt: where the pointer is along the track, 0–1; a vertical bar runs bottom → top", () => {
    assert.equal(S.fracAt(25, 100, false), 0.25);
    assert.equal(S.fracAt(-5, 100, false), 0);
    assert.equal(S.fracAt(150, 100, false), 1);
    assert.equal(S.fracAt(25, 100, true), 0.75);
    assert.equal(S.fracAt(10, 0, false), 0, "no track yet");
});

test("wheel: one notch moves 5 %, never past the ends", () => {
    assert.equal(S.wheel(0.5, 1), 0.55);
    assert.equal(S.wheel(0.02, -1), 0);
    assert.equal(S.wheel(0.98, 1), 1);
});

test("kbdLevel: a fraction → the nearest of the backlight's few levels", () => {
    assert.equal(S.kbdLevel(0.4, 3), 1);
    assert.equal(S.kbdLevel(0.6, 3), 2);
    assert.equal(S.kbdLevel(1.2, 3), 3);
    assert.equal(S.kbdLevel(-1, 3), 0);
    assert.equal(S.kbdLevel(0.5, 0), 0);
});

test("length: the track length setting, 40–240 px (default 90)", () => {
    assert.equal(S.length(undefined), 90);
    assert.equal(S.length(10), 40);
    assert.equal(S.length(500), 240);
    assert.equal(S.length(120.4), 120);
});
