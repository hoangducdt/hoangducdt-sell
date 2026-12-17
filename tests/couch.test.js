// 6.151: lib/couch.js — couch mode: gamepad controls → navigation steps, the grid of tiles.
const test = require("node:test");
const assert = require("node:assert");
const C = require("../lib/couch.js");

function run(inputs) {
    let s = C.STATE0;
    const out = [];
    for (const i of inputs) { const r = C.step(s, i); s = r.s; out.push(...r.out); }
    return { s, out };
}

test("buttons: A selects, B goes back, Start / Guide close, the D-pad steps once per press", () => {
    assert.deepEqual(run([{ button: "south", down: true }, { button: "south", down: false }]).out, ["select"]);
    assert.deepEqual(run([{ button: "east", down: true }]).out, ["back"]);
    assert.deepEqual(run([{ button: "start", down: true }, { button: "mode", down: true }]).out, ["close", "close"]);
    const r = run([{ button: "dright", down: true }, { button: "dright", down: true }, { button: "dright", down: false }, { button: "dup", down: true }]);
    assert.deepEqual(r.out, ["right", "up"]);
    assert.equal(r.s.held, "up");
    assert.deepEqual(run([{ button: "north", down: true }, { button: "lb", down: true }]).out, []);
});

test("the stick: one step past the threshold, none while held, again after coming back (hysteresis)", () => {
    const r = run([{ axis: "lx", v: 0.3 }, { axis: "lx", v: 0.7 }, { axis: "lx", v: 0.9 }, { axis: "lx", v: 0.5 },
                   { axis: "lx", v: 0.2 }, { axis: "lx", v: 0.8 }]);
    assert.deepEqual(r.out, ["right", "right"]);
    assert.equal(r.s.held, "right");
    assert.equal(run([{ axis: "ly", v: -0.9 }, { axis: "ly", v: 0 }]).s.held, "");
    // a wobble on the other axis while held does not drop the direction or step twice
    assert.deepEqual(run([{ axis: "ly", v: 0.9 }, { axis: "lx", v: 0.1 }, { axis: "lx", v: -0.2 }]).out, ["down"]);
    // going round to another direction: a step there
    assert.deepEqual(run([{ axis: "ly", v: 0.9 }, { axis: "lx", v: -0.95 }]).out, ["down", "left"]);
});

test("the hat (D-pad as axes): −1 / 0 / 1", () => {
    const r = run([{ axis: "haty", v: -1 }, { axis: "haty", v: 0 }, { axis: "hatx", v: 1 }, { axis: "hatx", v: 0 }]);
    assert.deepEqual(r.out, ["up", "right"]);
    assert.equal(r.s.held, "");
});

test("inputs that are not navigation: nothing", () => {
    assert.deepEqual(run([{ axis: "rt", v: 1 }, { axis: "lx", v: NaN }, {}, null]).out, []);
});

test("move(): a grid with no wrapping; down onto a short last row lands on its last tile", () => {
    // 0 1 2 3
    // 4 5 6 7
    // 8 9
    assert.equal(C.move(0, "left", 10, 4), 0);
    assert.equal(C.move(0, "right", 10, 4), 1);
    assert.equal(C.move(3, "right", 10, 4), 3);
    assert.equal(C.move(9, "right", 10, 4), 9);
    assert.equal(C.move(1, "down", 10, 4), 5);
    assert.equal(C.move(5, "down", 10, 4), 9);
    assert.equal(C.move(7, "down", 10, 4), 9);
    assert.equal(C.move(9, "down", 10, 4), 9);
    assert.equal(C.move(9, "up", 10, 4), 5);
    assert.equal(C.move(2, "up", 10, 4), 2);
    assert.equal(C.move(42, "left", 10, 4), 8);   // (out of range: clamped first)
    assert.equal(C.move(3, "down", 0, 4), 0);
});

test("quick tiles: ids unique, full rows of 4; the ones that end the session ask twice", () => {
    const ids = C.QUICK.map(q => q.id);
    assert.equal(ids.length % 4, 0);
    assert.equal(new Set(ids).size, ids.length);
    assert.deepEqual(C.QUICK.filter(q => q.confirm).map(q => q.id), ["suspend", "poweroff"]);
});
