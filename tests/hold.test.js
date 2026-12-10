// components/Hold.qml: acquire/release stay balanced — one acquire when created wanted, one per
// change, one release when it goes (5.68.4). (Its Component.onCompleted sync is a belt: with Qt 6.12
// the initial binding already fires onWantChanged.)
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const qml = ["qml6", "qml"].find(b => spawnSync("sh", ["-c", "command -v " + b]).status === 0);

test("Hold: acquire on creation when wanted, once per change, release on destruction", { skip: !qml && "no qml6 here" }, () => {
    const r = spawnSync(qml, [path.join(__dirname, "qml", "HoldHarness.qml")], {
        env: Object.assign({}, process.env, { QT_QPA_PLATFORM: "offscreen", QT_FORCE_STDERR_LOGGING: "1" }), encoding: "utf8", timeout: 20000
    });
    const m = /LOG (\[.*\])/.exec(r.stderr + r.stdout);
    assert.ok(m, "no log from the harness:\n" + r.stderr);
    assert.deepEqual(JSON.parse(m[1]), ["acquire", "release", "acquire", "release"]);
});
