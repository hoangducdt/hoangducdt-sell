// 5.45 task lines in the notes + Pomodoro
const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../lib/todos.js");
const P = require("../lib/pomodoro.js");

const NOTE = "# Việc\n- [ ] mua sữa\n  * [x] gọi điện\nchữ thường\n- [ ]    \n+ [X] xong rồi";

test("todos.parse: '- [ ]' / '- [x]' lines (also * +, indented, X), empty ones out", () => {
    assert.deepEqual(T.parse(NOTE), [
        { line: 1, done: false, text: "mua sữa" },
        { line: 2, done: true, text: "gọi điện" },
        { line: 5, done: true, text: "xong rồi" }
    ]);
    assert.deepEqual(T.parse(""), []);
});

test("todos.toggle flips that line only; any other line leaves the text as it is", () => {
    const t = T.toggle(NOTE, 1);
    assert.equal(t.split("\n")[1], "- [x] mua sữa");
    assert.equal(T.toggle(t, 1), NOTE);
    assert.equal(T.toggle(NOTE, 2).split("\n")[2], "  * [ ] gọi điện");
    assert.equal(T.toggle(NOTE, 3), NOTE);
    assert.equal(T.toggle(NOTE, 99), NOTE);
});

test("pomodoro: focus → short break … the every-th focus → long break, then round 1 again", () => {
    const o = { focus: 25, short: 5, long: 15, every: 2 };
    let s = P.first();
    assert.deepEqual(s, { phase: "focus", round: 1 });
    s = P.next(s, o); assert.deepEqual(s, { phase: "short", round: 1 });
    s = P.next(s, o); assert.deepEqual(s, { phase: "focus", round: 2 });
    s = P.next(s, o); assert.deepEqual(s, { phase: "long", round: 2 });
    assert.equal(P.seconds(s, o), 900);
    s = P.next(s, o); assert.deepEqual(s, { phase: "focus", round: 1 });
});

test("pomodoro.settings: bad values → defaults, kept in range", () => {
    assert.deepEqual(P.settings({ focus: "x", short: -1, long: 999, every: 1 }), { focus: 25, short: 5, long: 120, every: 4 });
});
