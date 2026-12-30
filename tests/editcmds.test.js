const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../lib/editcmds.js");
const T = require("../lib/edittools.js");
const fs = require("node:fs"), path = require("node:path");

test("every command has one name, a group, a translation, and keys nobody else has", () => {
    const ids = C.COMMANDS.map(c => c.id), keys = C.COMMANDS.flatMap(c => c.keys);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(new Set(keys).size, keys.length);
    const src = fs.readFileSync(path.join(__dirname, "../lib/i18n.js"), "utf8");
    const missing = C.COMMANDS.map(c => c.name).concat(Object.values(C.GROUPS), C.COMMANDS.map(c => c.sub).filter(x => x)).filter(n => src.indexOf(JSON.stringify(n) + ": [") < 0);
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
    assert.ok(got.length > 4 && got.some(id => id === "line:sortUp"));
    assert.equal(C.search(C.COMMANDS, "luu")[0].id, "save");
    assert.equal(C.search(C.COMMANDS, "zzz").length, 0);
});

test("a menu holds every command of its group once; the short menus only name what exists", () => {
    const flat = l => l.flatMap(x => x.items ? x.items : [x]).map(x => x.id).filter(x => x);
    assert.deepEqual(Object.keys(C.GROUPS).flatMap(g => flat(C.menu(g))).sort(), C.COMMANDS.map(c => c.id).sort());
    for (const id of flat(C.tabMenu()).concat(flat(C.textMenu()))) assert.ok(C.COMMANDS.some(c => c.id === id), id);
    for (const g of C.tabMenu().concat(C.textMenu())) assert.ok(!g.sub || g.items.length, g.sub);
});

test("own keys win over the usual ones and can be taken back", t => {
    t.after(() => C.setKeys(null));
    C.setKeys({ hash: "ctrl+s", save: "x", print: "" });
    assert.deepEqual([C.forKey("s", true), C.forKey("p", true), C.keyName(C.COMMANDS.find(c => c.id === "hash")), C.ownerOf("ctrl+o")], ["hash", "", "Ctrl+S", "open"]);
    C.setKeys(null);
    assert.equal(C.forKey("s", true), "save");
    assert.deepEqual(["ctrl+k", "alt+shift+x", "f5", "shift+f11", "a", "shift+a", "ctrl+", "f13"].map(C.goodKey), [true, true, true, true, false, false, false, false]);
});

test("a locked text refuses every command that writes", () => {
    for (const id of ["undo", "paste", "line:join", "retype:", "markCut", "wrapRows:", "newline"]) assert.ok(C.writes(id), id);
    for (const id of ["copy", "all", "markCopy", "move:left", "tint:1", "fold", "seek:"]) assert.ok(!C.writes(id), id);
});
