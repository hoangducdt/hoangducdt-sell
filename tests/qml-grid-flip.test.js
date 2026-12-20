// audit 11 R1#6: a bar Grid turned vertical by "rows: v ? -1 : 1" + "columns: v ? 1 : -1" changed the two one
// after the other — between them rows = columns = 1, and Qt warned "Grid contains more visible items … than
// rows*columns". A Grid that flips sets only columns (rows follow): one property, no state in between.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
// the tracked QML files (not temp/ copies)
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

// (rows and columns both unset, a Grid takes 4 columns: the row form gives room for every item)
test("a flipping Grid's row form is not columns: -1", () => {
    const bad = [];
    for (const f of qmlFiles()) {
        fs.readFileSync(f, "utf8").split("\n").forEach((line, i) => {
            if (/^\s*columns:\s*[^\n]*\?\s*1\s*:\s*-1\s*$/.test(line)) bad.push(path.relative(root, f) + ":" + (i + 1));
        });
    }
    assert.deepEqual(bad, []);
});
