const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("no ScriptAction in the shell's QML", () => {
    const root = path.join(__dirname, ".."), bad = [];
    const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name);
        if (e.isDirectory()) { if (!/node_modules|^\.|^temp$/.test(e.name)) walk(p); }
        else if (p.endsWith(".qml") && /\bScriptAction\s*\{/.test(fs.readFileSync(p, "utf8"))) bad.push(path.relative(root, p));
    } };
    walk(root);
    assert.deepEqual(bad, []);
});
