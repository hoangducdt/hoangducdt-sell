const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../lib/editcmds.js");
const T = require("../lib/edittools.js");
const I = require("../lib/i18n.js");
const fs = require("node:fs"), path = require("node:path");

test("every command has one name, a group, a translation, and keys nobody else has", () => {
    const ids = C.COMMANDS.map(c => c.id), keys = C.COMMANDS.flatMap(c => c.keys);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(new Set(keys).size, keys.length);
    const src = fs.readFileSync(path.join(__dirname, "../lib/i18n.js"), "utf8");
    const missing = C.COMMANDS.map(c => c.name).concat(Object.values(C.GROUPS)).filter(n => src.indexOf(JSON.stringify(n) + ": [") < 0);
    assert.deepEqual(missing, []);
});

test("every line, case and code tool is offered, and nothing that does not exist", () => {
    const of = p => C.COMMANDS.filter(c => c.id.startsWith(p + ":")).map(c => c.id.slice(p.length + 1)).sort();
    assert.deepEqual([of("line"), of("case"), of("code")], [T.LINES, T.CASES, T.CODES].map(o => Object.keys(o).sort()));
});

test("every command is carried out somewhere", () => {
    const qml = ["EditView", "EditorWindow"].map(f => fs.readFileSync(path.join(__dirname, "../modules/apps/edit", f + ".qml"), "utf8"));
    const lost = C.COMMANDS.filter(c => c.id.indexOf(":") < 0 && !new RegExp("\\bcase \"" + c.id + "\"").test(qml[C.inView(c.id) ? 0 : 1])).map(c => c.id);
    assert.deepEqual(lost, []);
});

test("keys: commands first, then moving, with shift to extend; unknown ones are left alone", () => {
    assert.deepEqual([C.forKey("s", true), C.forKey("left", false, true), C.forKey("left", true), C.forKey("up", false, true, true), C.forKey("up", false, false, true), C.forKey("a"), C.forKey("left", false, false, true)], ["save", "extend:left", "move:wordLeft", "caretUp", "rowsUp", "", ""]);
    assert.equal(C.keyName(C.COMMANDS.find(c => c.id === "saveAs")), "Ctrl+Shift+S");
});

test("commands are found without accents, the start of a name first", () => {
    const got = C.search(C.COMMANDS, "sap xep").map(c => c.id);
    assert.equal(got.length, 4);
    assert.equal(C.search(C.COMMANDS, "luu")[0].id, "save");
    assert.equal(C.search(C.COMMANDS, "zzz").length, 0);
});
