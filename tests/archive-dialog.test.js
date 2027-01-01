const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const src = fs.readFileSync(path.join(__dirname, "../modules/apps/files/ArchiveDialog.qml"), "utf8");
const NAMES = ["say", "ask", "cancel", "reload", "unlock", "act", "openEntry", "lift", "setDown", "extractTo", "deletePicked", "testArchive", "add", "commitRename", "hear", "close"];

function dialog() {
    const body = NAMES.map(n => {
        const at = src.indexOf("    function " + n + "("), line = src.slice(at, src.indexOf("\n", at));
        assert.ok(at > 0, n);
        const text = line.endsWith("}") ? line : src.slice(at, src.indexOf("\n    }", at) + 6);
        return text.replace(/^( *function \w+\()([^)]*)\)(?:: \w+)?/, (_, head, args) => head + args.replace(/: \w+/g, "") + ")") + "\nroot." + n + " = " + n + ";";
    }).join("\n");
    const sent = [], log = [];
    const root = {
        open: true, archivePath: "/x/a.7z", destDir: "/x", secret: "", needSecret: false, entries: [], picked: {}, folder: "", previewEntry: "", previewText: "", previewCut: false, statusText: "", failed: false,
        renaming: false, renameFrom: "", conflictOp: "", adding: [], waiting: 0, note: "", lifted: [], liftId: 0, held: false, carrying: false, outList: [], outDir: "", openDir: "/o", selectedPaths: [], lastAsked: null, refused: null,
        troubles: { password: "cần mật khẩu" }, pwField: { text: "" }, findField: { text: "" }, renameField: { text: "", input: {} }, backend: { nextId: 1, send: l => sent.push(l) },
        openAsked: p => log.push("open " + p), closed: () => {}, folderAsked: () => {}, I18n: { tr: s => Object.assign(Object(s), { arg: v => s.replace("%1", v) }) }, FB: { shown: s => s },
        A: require("../lib/filearchive.js")
    };
    new Function("root", "with (root) {\n" + body + "\n}")(root);
    return { root, sent: () => sent.map(l => JSON.parse(l)), log, fail: code => root.hear({ ev: "archiveError", op: JSON.parse(sent.at(-1)).op, id: root.waiting, code }), ok: m => root.hear(Object.assign({ id: root.waiting }, m)) };
}

test("a refused extraction runs again by itself with the password just typed, and only a right one closes the field", () => {
    const d = dialog();
    d.root.extractTo(["a.txt"], "/x", "");
    d.fail("password");
    assert.equal(d.root.needSecret, true);
    for (const word of ["sai", "đúng"]) {
        d.root.pwField.text = word;
        d.root.unlock();
        const last = d.sent().at(-1);
        assert.equal(last.op, "archiveExtractSelected");
        assert.ok(JSON.stringify(last).includes(word));
        assert.equal(d.root.needSecret, true, "the field stays until the archive accepts the password");
        if (word === "sai") { d.fail("password"); assert.equal(d.root.statusText, "cần mật khẩu"); assert.equal(d.root.needSecret, true); }
    }
    d.ok({ ev: "archiveOk", op: "archiveExtractSelected" });
    assert.equal(d.root.needSecret, false);
    assert.equal(d.root.refused, null);
    assert.equal(d.sent().length, 3);
});

test("a refused delete, once unlocked, removes what was picked when it was asked for, not what is picked now", () => {
    const d = dialog();
    d.root.selectedPaths = ["a.txt"];
    d.root.deletePicked();
    d.fail("password");
    d.root.selectedPaths = ["b.txt"];
    d.root.pwField.text = "mk";
    d.root.unlock();
    const s = JSON.stringify(d.sent().at(-1));
    assert.ok(s.includes("a.txt") && !s.includes("b.txt"));
});

test("hidden names list again, a refused drag only lists again, and closing forgets what was refused", () => {
    const d = dialog();
    d.root.reload();
    d.fail("password");
    d.root.pwField.text = "mk";
    d.root.unlock();
    assert.equal(d.sent().at(-1).op, "archiveList");
    d.ok({ ev: "archiveList", entries: [] });
    assert.equal(d.root.needSecret, false);
    d.root.lift("a.txt");
    d.fail("password");
    d.root.unlock();
    assert.equal(d.sent().at(-1).op, "archiveList");
    d.ok({ ev: "archiveList", entries: [] });
    d.root.testArchive();
    d.fail("password");
    assert.notEqual(d.root.refused, null);
    d.root.close();
    assert.equal(d.root.refused, null);
    assert.match(src, /function openArchive\([\s\S]{0,900}refused = null;[\s\S]{0,500}reload\(\);/);
});

test("a right password followed by a name clash is settled: cancelling the clash leaves no password field and nothing to run again", () => {
    const d = dialog();
    d.ok({ ev: "archiveList", entries: [{ path: "a.txt" }] });
    for (const code of ["exists", "space", "cancelled"]) {
        d.root.extractTo(["a.txt"], "/x", "");
        d.fail("password");
        d.root.pwField.text = "mk";
        d.root.unlock();
        d.fail(code);
        assert.equal(d.root.needSecret, false, code);
        assert.equal(d.root.refused, null, code);
        assert.equal(d.root.conflictOp, code === "exists" ? "archiveExtractSelected" : "");
        d.root.conflictOp = "";
    }
});

test("an archive with hidden names keeps asking while its list has not been read", () => {
    const d = dialog();
    d.root.reload();
    d.fail("password");
    d.root.pwField.text = "mk";
    d.root.unlock();
    d.fail("cancelled");
    assert.equal(d.root.needSecret, true);
    d.root.unlock();
    assert.equal(d.sent().at(-1).op, "archiveList");
});
