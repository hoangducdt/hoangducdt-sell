// audit 4 R1#H1: config.json is read back after each of our writes (watchChanges). A Config.set made
// in between (a write still pending) must win over that older copy — it used to replace the new value
// in memory, and the pending write then saved the old one (two `config set` ~0.3 s apart: 3/3 lost).
const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../lib/merge.js");

test("readBack: the file read replaces the config only when no write of ours is pending and it differs", () => {
    const cur = { a: 1, b: 6 };
    assert.equal(M.readBack({ a: 1 }, cur, true), null, "a write pending: ours wins");
    assert.equal(M.readBack({ a: 1, b: 6 }, cur, false), null, "same content: no churn");
    assert.deepEqual(M.readBack({ a: 2 }, cur, false), { a: 2 }, "edited outside: taken");
});

test("Config.qml decides with readBack (the pending write timer)", () => {
    const qml = require("node:fs").readFileSync(require("node:path").join(__dirname, "../config/Config.qml"), "utf8");
    assert.match(qml, /Merge\.readBack\(parsed, root\.user, writeTimer\.running( \|\| held)?\)/);
});
