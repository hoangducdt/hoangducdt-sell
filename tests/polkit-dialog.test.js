// audit 11 R5#4: a polkit request left unanswered kept its window over the screen and the caret blinking
// (1 Hz, +0.5–0.7 % qs) for ever — after a few minutes with nothing typed it is cancelled (the asking
// program gets "not authorized", as with Escape)
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const src = fs.readFileSync(path.join(__dirname, "../modules/polkit/PolkitDialog.qml"), "utf8");
const Q = require("./lib/qmlblocks.js");

test("PolkitDialog: a Timer cancels the request while open, restarted by typing and each new request", () => {
    const timers = Q.blocks(src, "Timer").map(b => b.own);
    const t = timers.find(o => /onTriggered:[^\n]*win\.cancel\(\)/.test(o));
    assert.ok(t, "a Timer that cancels");
    assert.match(t, /running:\s*win\.open\b/);
    assert.doesNotMatch(t, /repeat:\s*true/);
    const ms = Number((/interval:\s*(\d+)/.exec(t) || [])[1]);
    assert.ok(ms >= 2 * 60000 && ms <= 10 * 60000, "a few minutes: " + ms);
    assert.match(src, /onTextChanged:[^\n]*idle\.restart\(\)/, "typing restarts it");
    assert.match(src, /onFlowChanged:[^\n]*\{[^}]*idle\.restart\(\)|function reset\(\)[^}]*idle\.restart\(\)/, "a new request restarts it");
});
