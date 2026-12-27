const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const lib = path.join(__dirname, "..", "lib");
const MISSING_IN_QML = [/\.matchAll\(/];

test("lib/*.js run in QML too: no String methods the QML engine lacks (matchAll threw in the file manager)", () => {
    const bad = [];
    for (const f of fs.readdirSync(lib).filter(n => n.endsWith(".js"))) {
        fs.readFileSync(path.join(lib, f), "utf8").split("\n").forEach((line, i) => {
            if (MISSING_IN_QML.some(re => re.test(line))) bad.push(`lib/${f}:${i + 1}  ${line.trim().slice(0, 80)}`);
        });
    }
    assert.deepEqual(bad, []);
});
