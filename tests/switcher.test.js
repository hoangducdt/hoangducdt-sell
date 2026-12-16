"use strict";
// 6.94: Alt+Tab in three looks — carousel (a row of cards), grid (rows of cards), compact (a list)
const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../lib/switcher.js");

test("style: carousel | grid | compact, anything else = carousel", () => {
    assert.deepEqual(W.STYLES, ["carousel", "grid", "compact"]);
    assert.equal(W.style("grid"), "grid");
    assert.equal(W.style("nope"), "carousel");
    assert.equal(W.style(undefined), "carousel");
});

test("cols: the grid's columns — as many as fit, at most 6, at least 1", () => {
    assert.equal(W.cols(3, 1000, 160), 3, "fewer windows than fit: one row");
    assert.equal(W.cols(20, 1000, 160), 6);
    assert.equal(W.cols(20, 500, 160), 3);
    assert.equal(W.cols(0, 1000, 160), 1);
    assert.equal(W.cols(5, 50, 160), 1);
});

test("move: arrows / Tab — wrap around; Up / Down move a row in the grid, one in the compact list", () => {
    assert.equal(W.move(0, "next", 5, 3, "carousel"), 1);
    assert.equal(W.move(4, "next", 5, 3, "carousel"), 0);
    assert.equal(W.move(0, "prev", 5, 3, "carousel"), 4);
    assert.equal(W.move(1, "down", 7, 3, "grid"), 4);
    assert.equal(W.move(5, "down", 7, 3, "grid"), 6, "the last row is short: its last card");
    assert.equal(W.move(6, "down", 7, 3, "grid"), 0, "past the bottom: back to the top");
    assert.equal(W.move(1, "up", 7, 3, "grid"), 6);
    assert.equal(W.move(4, "up", 7, 3, "grid"), 1);
    assert.equal(W.move(2, "down", 5, 3, "compact"), 3);
    assert.equal(W.move(0, "up", 5, 3, "compact"), 4);
    assert.equal(W.move(2, "down", 5, 3, "carousel"), 3, "a row: Down = next");
    assert.equal(W.move(0, "next", 0, 3, "grid"), 0, "no windows");
});
