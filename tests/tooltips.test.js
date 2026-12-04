const test = require("node:test");
const assert = require("node:assert");
const T = require("../lib/tooltips.js");
const { DICT } = require("../lib/i18n.js");

test("generic icons have a default tooltip", () => {
    assert.equal(T.forIcon("delete"), "Xoá");
    assert.equal(T.forIcon("close"), "Đóng");
    assert.equal(T.forIcon("skip_next"), "Bài tiếp");
    assert.equal(T.forIcon("no_such_icon"), "");
    assert.equal(T.forIcon(""), "");
    assert.equal(T.forIcon(undefined), "");
});

test("every default tooltip is translated (en, zh)", () => {
    const missing = Object.values(T.ICON_TIPS).filter(v => !DICT[v] || DICT[v].length < 2);
    assert.deepEqual(missing, []);
});

test("every Vietnamese literal on a `tooltip:` line in the QML is translated", () => {
    const fs = require("node:fs"), path = require("node:path");
    const VN = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
    const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e =>
        e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".qml") ? [path.join(d, e.name)] : []);
    const missing = [];
    for (const f of walk(path.join(__dirname, "..", "modules")).concat(walk(path.join(__dirname, "..", "components"))))
        for (const l of fs.readFileSync(f, "utf8").split("\n")) {
            const m = /\btooltip:\s*([^;\n]*)/.exec(l);
            if (m) for (const s of m[1].match(/"[^"]*"/g) || []) { const k = s.slice(1, -1); if (VN.test(k) && !DICT[k]) missing.push(k); }
        }
    assert.deepEqual(missing, []);
});
