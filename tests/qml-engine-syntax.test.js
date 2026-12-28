const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("lib/*.js: no logical assignment (??= ||= &&=): node reads it, the QML engine does not and the whole shell fails to load", () => {
    const dir = path.join(__dirname, "../lib"), bad = [];
    for (const f of fs.readdirSync(dir).filter(n => n.endsWith(".js")))
        fs.readFileSync(path.join(dir, f), "utf8").split("\n").forEach((l, i) => { if (/(\?\?|\|\||&&)=(?!=)/.test(l.replace(/"(\\.|[^"\\])*"|'(\\.|[^'\\])*'/g, '""'))) bad.push(f + ":" + (i + 1)); });
    assert.deepEqual(bad, []);
});
