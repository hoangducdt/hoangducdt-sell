"use strict";
// lib/*.js is loaded by QML too, which warns "Variable X is used before its declaration" (qt.qml.usedbeforedeclared)
// for a top-level const named in a function written above it: works, but a warning in the real shell log
// (audit 6.160.8 R1-20). Each top-level const comes before any line naming it.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

function usedBefore(text) {
    const lines = text.split("\n"), out = [];
    lines.forEach((l, i) => {
        const m = /^const ([A-Za-z_$][\w$]*)\b/.exec(l);
        if (!m) return;
        const re = new RegExp("(^|[^\\w$.])" + m[1] + "(?![\\w$])");
        const at = lines.slice(0, i).findIndex(x => !/^\s*\/\//.test(x) && re.test(x.replace(/\/\/.*$/, "")));
        if (at >= 0) out.push(`${m[1]} (line ${i + 1}) used at line ${at + 1}`);
    });
    return out;
}

const dir = path.join(__dirname, "../lib");
for (const f of fs.readdirSync(dir).filter(n => n.endsWith(".js"))) {
    test(`${f}: no top-level const used above its declaration`, () => {
        assert.deepEqual(usedBefore(fs.readFileSync(path.join(dir, f), "utf8")), []);
    });
}

test("the check finds one (as onedrivesell.js had: ACCOUNTS_ORDER)", () => {
    assert.equal(usedBefore("function f() {\n    return A.length;\n}\nconst A = [1];\n").length, 1);
    assert.equal(usedBefore("const A = [1];\nfunction f() { return A; }\n").length, 0);
});
