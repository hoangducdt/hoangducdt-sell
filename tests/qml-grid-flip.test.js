const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
function qmlFiles() {
    return require("child_process").execFileSync("git", ["ls-files", "*.qml"], { cwd: root, encoding: "utf8" })
        .split("\n").filter(x => x).map(x => path.join(root, x));
}

test("no Grid flips rows and columns together (one changes first: rows*columns = 1)", () => {
    const bad = [];
    for (const f of qmlFiles()) {
        fs.readFileSync(f, "utf8").split("\n").forEach((line, i) => {
            if (/^\s*rows:\s*[^\n]*\?\s*-?\d+\s*:\s*-?\d+/.test(line)) bad.push(path.relative(root, f) + ":" + (i + 1));
        });
    }
    assert.deepEqual(bad, []);
});

test("a flipping Grid's row form is not columns: -1", () => {
    const bad = [];
    for (const f of qmlFiles()) {
        fs.readFileSync(f, "utf8").split("\n").forEach((line, i) => {
            if (/^\s*columns:\s*[^\n]*\?\s*1\s*:\s*-1\s*$/.test(line)) bad.push(path.relative(root, f) + ":" + (i + 1));
        });
    }
    assert.deepEqual(bad, []);
});
