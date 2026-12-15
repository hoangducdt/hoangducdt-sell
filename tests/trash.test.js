// 6.28: the home trash (FreeDesktop trash spec: Trash/files + Trash/info/<name>.trashinfo): count,
// list, restore, empty, empty what is older than N days.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { execFileSync, spawnSync } = require("node:child_process");
const T = require("../lib/trash.js");

function tree() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "trash-"));
    const trash = path.join(root, "Trash");
    fs.mkdirSync(path.join(trash, "files"), { recursive: true });
    fs.mkdirSync(path.join(trash, "info"), { recursive: true });
    const put = (name, orig, date, dir) => {
        if (dir) fs.mkdirSync(path.join(trash, "files", name)); else fs.writeFileSync(path.join(trash, "files", name), name);
        fs.writeFileSync(path.join(trash, "info", name + ".trashinfo"), `[Trash Info]\nPath=${orig}\nDeletionDate=${date}\n`);
    };
    return { root, trash, put };
}
const sh = (argv) => spawnSync(argv[0], argv.slice(1), { encoding: "utf8" });

test("LIST_SH + parse: one entry per .trashinfo, path decoded, newest first", () => {
    const { root, trash, put } = tree();
    put("a.txt", path.join(root, "docs/a.txt"), "2026-12-01T10:00:00");
    put("Ảnh hè.png", encodeURI(path.join(root, "Ảnh hè.png")), "2026-12-10T08:30:00");
    put("old", path.join(root, "old"), "2026-01-01T00:00:00", true);
    const out = execFileSync("sh", ["-c", T.LIST_SH, "sh", trash], { encoding: "utf8" });
    const e = T.parse(out);
    assert.deepEqual(e.map(x => x.name), ["Ảnh hè.png", "a.txt", "old"]);
    assert.equal(e[0].path, path.join(root, "Ảnh hè.png"));
    assert.equal(e[0].deleted, new Date(2026, 11, 10, 8, 30).getTime());
    assert.deepEqual(T.parse(execFileSync("sh", ["-c", T.LIST_SH, "sh", path.join(root, "none")], { encoding: "utf8" })), []);
    fs.rmSync(root, { recursive: true });
});

test("parse: junk lines and entries without a path are skipped; a bad %-escape kept as is", () => {
    assert.deepEqual(T.parse("x\tjunk\nb\tPath=/a%ZZ\nc\tDeletionDate=2026-01-01T00:00:00\n"),
        [{ name: "b", path: "/a%ZZ", deleted: 0 }]);
});

test("restoreArgv: back to its place; refuses when something is there; odd names / paths refused", () => {
    const { root, trash, put } = tree();
    put("a.txt", path.join(root, "docs/a.txt"), "2026-12-01T10:00:00");
    const r = sh(T.restoreArgv(trash, { name: "a.txt", path: path.join(root, "docs/a.txt") }));
    assert.equal(r.status, 0);
    assert.equal(fs.readFileSync(path.join(root, "docs/a.txt"), "utf8"), "a.txt");
    assert.ok(!fs.existsSync(path.join(trash, "info/a.txt.trashinfo")));
    put("a.txt", path.join(root, "docs/a.txt"), "2026-12-02T10:00:00");
    assert.notEqual(sh(T.restoreArgv(trash, { name: "a.txt", path: path.join(root, "docs/a.txt") })).status, 0);
    assert.ok(fs.existsSync(path.join(trash, "files/a.txt")), "kept in the trash");
    for (const bad of [{ name: "../x", path: "/a" }, { name: "x", path: "rel" }, { name: "x", path: "/a/../b" }, { name: "", path: "/a" }, { name: "..", path: "/a" }])
        assert.equal(T.restoreArgv(trash, bad), null, JSON.stringify(bad));
    assert.equal(T.restoreArgv("relative/Trash", { name: "x", path: "/a" }), null);
    fs.rmSync(root, { recursive: true });
});

test("emptyArgv / purgeArgv: only inside a …/Trash folder", () => {
    const { root, trash, put } = tree();
    put("a", "/x/a", "2026-12-01T10:00:00");
    put("b", "/x/b", "2026-01-01T10:00:00", true);
    put("c", "/x/c", "2026-01-02T10:00:00");
    assert.equal(sh(T.purgeArgv(trash, ["b", "c"])).status, 0);
    assert.deepEqual(fs.readdirSync(path.join(trash, "files")), ["a"]);
    assert.deepEqual(fs.readdirSync(path.join(trash, "info")), ["a.trashinfo"]);
    assert.equal(T.purgeArgv(trash, ["../../etc"]), null);
    assert.equal(T.purgeArgv(trash, []), null);
    assert.equal(sh(T.emptyArgv(trash)).status, 0);
    assert.deepEqual(fs.readdirSync(path.join(trash, "files")), []);
    assert.deepEqual(fs.readdirSync(path.join(trash, "info")), []);
    assert.equal(T.emptyArgv(root), null, "not a Trash folder");
    assert.equal(T.emptyArgv("/"), null);
    fs.rmSync(root, { recursive: true });
});

test("expired: names deleted more than N days ago; 0 days = never; unknown date never", () => {
    const now = new Date(2026, 11, 15).getTime(), day = 86400000;
    const e = [{ name: "new", deleted: now - day }, { name: "old", deleted: now - 31 * day }, { name: "nodate", deleted: 0 }];
    assert.deepEqual(T.expired(e, now, 30), ["old"]);
    assert.deepEqual(T.expired(e, now, 0), []);
    assert.deepEqual(T.expired(e, now, 1), ["old"]);
});
