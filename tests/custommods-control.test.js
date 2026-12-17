// 6.87 custom bar modules: refresh by signal (IPC), run condition, auto restart, hide when empty
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../lib/custommods.js");

test("normalize: runIf, hideEmpty, restart, signal — defaults keep old modules as they were", () => {
    const [m] = C.normalize([{ command: "date" }]);
    assert.equal(m.runIf, "");
    assert.equal(m.hideEmpty, false);
    assert.equal(m.restart, 10, "a stream that ended starts again after 10 s, as before");
    assert.equal(m.signal, 0);
    const [n] = C.normalize([{ command: "x", runIf: "pgrep -x mpd", hideEmpty: true, restart: 0, signal: 8 }]);
    assert.deepEqual([n.runIf, n.hideEmpty, n.restart, n.signal], ["pgrep -x mpd", true, 0, 8]);
    const [o] = C.normalize([{ command: "x", runIf: 5, hideEmpty: "yes", restart: 999999, signal: 99 }]);
    assert.deepEqual([o.runIf, o.hideEmpty, o.restart, o.signal], ["", false, 86400, 0]);
    assert.equal(C.normalize([{ command: "x", restart: -3, signal: -1 }])[0].restart, 0);
    assert.equal(C.normalize([{ command: "x", signal: 2.6 }])[0].signal, 3);
});

test("runArgv: a run condition runs first; failing prints the skip marker and nothing else runs", () => {
    assert.deepEqual(C.runArgv("date", 10, ""), ["timeout", "-k", "2", "10", "sh", "-c", "date"]);
    const a = C.runArgv("date", 10, "test -e /x");
    assert.deepEqual(a.slice(0, 6), ["timeout", "-k", "2", "10", "sh", "-c"]);
    // the condition and the command are arguments, never pasted into the script (no quoting to break)
    assert.equal(a[7], "sell-custom");
    assert.equal(a[8], "test -e /x");
    assert.equal(a[9], "date");
    assert.ok(a[6].indexOf("test -e") < 0 && a[6].indexOf(C.SKIP) >= 0);
    assert.deepEqual(C.runArgv("tail -f x", 0, "  ").slice(0, 2), ["sh", "-c"]);
});

test("runArgv: the script really skips / runs (sh)", { skip: process.platform === "win32" }, () => {
    const { execFileSync } = require("node:child_process");
    const run = (cmd, cond) => execFileSync(C.runArgv(cmd, 0, cond)[0], C.runArgv(cmd, 0, cond).slice(1)).toString();
    assert.equal(run("echo hi", "true"), "hi\n");
    assert.equal(run("echo hi", "false"), C.SKIP + "\n");
    assert.equal(run("echo hi", "echo noise; exit 1"), C.SKIP + "\n", "what the condition prints is not shown");
    assert.equal(run("echo \"$0\"", "true").trim().length > 0, true);
});

test("isSkip: only the marker as the first non-empty line", () => {
    assert.equal(C.isSkip(C.SKIP + "\n"), true);
    assert.equal(C.isSkip("\n" + C.SKIP), true);
    assert.equal(C.isSkip("42\n" + C.SKIP), false);
    assert.equal(C.isSkip(""), false);
    assert.equal(C.isSkip(null), false);
});

test("hidden: condition failed, or empty output with hideEmpty", () => {
    const empty = C.parseOutput("", 60), some = C.parseOutput("42", 60), pct = C.parseOutput('{"percentage":5}', 60);
    const m = C.normalize([{ command: "x" }])[0], h = C.normalize([{ command: "x", hideEmpty: true }])[0];
    assert.equal(C.hidden(m, empty, false), false, "without hideEmpty the icon stays");
    assert.equal(C.hidden(m, some, true), true, "a failed condition always hides");
    assert.equal(C.hidden(h, empty, false), true);
    assert.equal(C.hidden(h, some, false), false);
    assert.equal(C.hidden(h, pct, false), false, "a percentage is something to show");
    assert.equal(C.hidden(null, some, false), true);
});

test("matches: refresh by id, all, or signal number", () => {
    const m = C.normalize([{ id: "custom-a", command: "x", signal: 8 }])[0];
    assert.equal(C.matches(m, "custom-a", 0), true);
    assert.equal(C.matches(m, "custom-b", 0), false);
    assert.equal(C.matches(m, "all", 0), true);
    assert.equal(C.matches(m, "", 8), true);
    assert.equal(C.matches(m, "", 9), false);
    assert.equal(C.matches(C.normalize([{ command: "x" }])[0], "", 0), false, "signal 0 = none");
    assert.equal(C.matches(null, "all", 0), false);
});

test("restartDelay: ms before a stream that ended starts again; -1 = never", () => {
    assert.equal(C.restartDelay(C.normalize([{ command: "x" }])[0]), 10000);
    assert.equal(C.restartDelay(C.normalize([{ command: "x", restart: 0 }])[0]), -1);
    assert.equal(C.restartDelay(C.normalize([{ command: "x", restart: 2 }])[0]), 2000);
    assert.equal(C.restartDelay(null), -1);
});
