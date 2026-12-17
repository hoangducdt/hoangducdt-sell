const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const R = require("../lib/run.js");

test("remember: newest first, no repeats, trimmed, capped; a leading space is not kept", () => {
    let h = [];
    h = R.remember(h, "ls -la");
    h = R.remember(h, "echo hi  ");
    assert.deepEqual(h, ["echo hi", "ls -la"]);
    h = R.remember(h, "ls -la");
    assert.deepEqual(h, ["ls -la", "echo hi"]);
    assert.deepEqual(R.remember(h, ""), h);
    assert.deepEqual(R.remember(h, "   "), h);
    let big = [];
    for (let i = 0; i < R.MAX + 10; i++) big = R.remember(big, "c" + i);
    assert.equal(big.length, R.MAX);
    assert.equal(big[0], "c" + (R.MAX + 9));
    assert.deepEqual(R.remember(["a"], "x".repeat(R.LONG + 1)), ["a"]);
});

test("secret: a command typed with a leading space is run but not remembered", () => {
    assert.equal(R.secret(" export TOKEN=1"), true);
    assert.equal(R.secret("export TOKEN=1"), false);
    assert.deepEqual(R.remember(["a"], " export TOKEN=1"), ["a"]);
});

test("forget, normalise", () => {
    assert.deepEqual(R.forget(["a", "b", "a"], "a"), ["b"]);
    assert.deepEqual(R.normalise(null), []);
    assert.deepEqual(R.normalise("x"), []);
    assert.deepEqual(R.normalise(["a", 3, "", "a", " b "]), ["a", "b"]);
    assert.deepEqual(R.parseHistory('["x","y"]'), ["x", "y"]);
    assert.deepEqual(R.parseHistory("{bad"), []);
});

test("argv: background and in a terminal that stays open", () => {
    assert.deepEqual(R.runArgv("echo hi"), ["sh", "-c", "echo hi"]);
    assert.equal(R.runArgv("  "), null);
    const a = R.holdArgv("echo 'hi there'; exit 3");
    assert.equal(a[0], "sh");
    assert.equal(a[a.length - 1], "echo 'hi there'; exit 3");
    // the command runs, its status is shown, then it waits for Enter (stdin closed here: ends)
    const r = spawnSync(a[0], a.slice(1), { input: "\n", encoding: "utf8" });
    assert.match(r.stdout, /hi there/);
    assert.match(r.stdout, /\[3\]/);
    assert.equal(R.holdArgv(""), null);
});

test("matches: history filtered by what was typed", () => {
    const h = ["git status", "ls -la", "git push"];
    assert.deepEqual(R.matches(h, ""), h);
    assert.deepEqual(R.matches(h, "git"), ["git status", "git push"]);
    assert.deepEqual(R.matches(h, "GIT P"), ["git push"]);
    assert.deepEqual(R.matches(h, "git status"), ["git status"]);
});
