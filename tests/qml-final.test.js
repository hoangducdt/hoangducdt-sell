const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");

// Item's anchor lines (left, right, top, bottom, …) are FINAL: a QML property of that name makes the
// whole file fail to load ("Cannot override FINAL property") — and qmllint here doesn't say it.
// (Not on objects that aren't Items: windows, Scope, QtObject, Singleton.)
const FINAL = ["left", "right", "top", "bottom", "horizontalCenter", "verticalCenter", "baseline"];
test("no QML property named like an Item anchor line (FINAL: the file wouldn't load)", () => {
    const root = path.join(__dirname, ".."), bad = [];
    const re = new RegExp(`^(\\s*)(?:readonly\\s+|required\\s+|default\\s+)*property\\s+[\\w.<>]+\\s+(${FINAL.join("|")})\\b`);
    const notItem = /Window$|^(Scope|QtObject|Singleton|Variants|Instantiator)$/;
    // the type of the object a property line is in: the nearest line above, less indented, "Type {"
    const owner = (lines, i, ind) => { for (let k = i - 1; k >= 0; k--) { const m = /^(\s*)([A-Z][\w.]*)\s*\{/.exec(lines[k]); if (m && m[1].length < ind) return m[2].split(".").pop(); } return ""; };
    const check = text => { const lines = text.split("\n");
        return lines.some((l, i) => { const m = re.exec(l); return m && !notItem.test(owner(lines, i, m[1].length)); }); };
    const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name);
        if (e.isDirectory()) { if (!/node_modules|^\.|^temp$/.test(e.name)) walk(p); }
        else if (p.endsWith(".qml") && check(fs.readFileSync(p, "utf8"))) bad.push(path.relative(root, p)); } };
    walk(root);
    assert.deepEqual(bad, []);
});
