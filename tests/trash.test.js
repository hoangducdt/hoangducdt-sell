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

test("opening the trash: a file manager that takes addresses gets trash:///, every other default leads to Sell's own list", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "trash-open-"));
    try {
        const bin = path.join(d, "bin"), apps = path.join(d, "data/applications"), log = path.join(d, "log");
        fs.mkdirSync(bin); fs.mkdirSync(path.join(apps, "kde"), { recursive: true });
        fs.writeFileSync(path.join(bin, "xdg-mime"), '#!/bin/sh\ncase "$3" in x-scheme-handler/trash) printf "%s" "$SCHEME_APP";; inode/directory) printf "%s" "$DIR_APP";; esac\n', { mode: 0o755 });
        fs.writeFileSync(path.join(bin, "gio"), '#!/bin/sh\necho "$@" >> "$GIO_LOG"\nexit "${GIO_EXIT:-0}"\n', { mode: 0o755 });
        const app = (f, exec) => fs.writeFileSync(path.join(apps, f), `[Desktop Entry]\nExec=${exec}\n`);
        app("org.gnome.Nautilus.desktop", "nautilus --new-window %U");
        app("kde/dolphin.desktop", "dolphin %u");
        app("plain.desktop", "plain %F");
        app("kitty-open.desktop", "kitty +open %U");
        app("dev.hoangducdt.sell.files.desktop", "app.sh files %F");
        const open = env => {
            fs.rmSync(log, { force: true });
            const r = spawnSync("sh", ["-c", T.OPEN_SH], { encoding: "utf8", env: { PATH: bin + ":" + process.env.PATH, HOME: d, XDG_DATA_HOME: path.join(d, "data"), XDG_DATA_DIRS: path.join(d, "none"), GIO_LOG: log, ...env } });
            return [r.stdout.trim(), fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim() : ""];
        };
        const own = ["settings", ""], outside = f => ["", `launch ${path.join(apps, f)} trash:///`];
        assert.deepEqual(open({ DIR_APP: "dev.hoangducdt.sell.files.desktop" }), own);
        assert.deepEqual(open({ DIR_APP: "kitty-open.desktop" }), own);
        assert.deepEqual(open({ DIR_APP: "plain.desktop" }), own);
        assert.deepEqual(open({ DIR_APP: "removed.desktop" }), own);
        assert.deepEqual(open({}), own);
        assert.deepEqual(open({ DIR_APP: "org.gnome.Nautilus.desktop" }), outside("org.gnome.Nautilus.desktop"));
        fs.writeFileSync(path.join(apps, "action.desktop"), "[Desktop Entry]\nExec=files %F\n[Desktop Action w]\nExec=files -w %U\n");
        assert.deepEqual(open({ DIR_APP: "action.desktop" }), own, "only the main command counts");
        assert.deepEqual(open({ DIR_APP: "kde-dolphin.desktop" }), outside("kde/dolphin.desktop"));
        assert.deepEqual(open({ SCHEME_APP: "org.gnome.Nautilus.desktop", DIR_APP: "dev.hoangducdt.sell.files.desktop" }), outside("org.gnome.Nautilus.desktop"));
        assert.deepEqual(open({ DIR_APP: "org.gnome.Nautilus.desktop", GIO_EXIT: "2" }), ["settings", outside("org.gnome.Nautilus.desktop")[1]]);
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("the trash folders exist before they are watched, and emptying keeps the same folders so the count stays live", () => {
    const { root, trash, put } = tree();
    const fresh = path.join(root, "new/Trash");
    assert.equal(sh(T.ensureArgv(fresh)).status, 0);
    assert.equal(fs.statSync(path.join(fresh, "info")).mode & 0o777, 0o700);
    assert.equal(T.ensureArgv("/etc"), null);
    put("a", "/x/a", "2026-12-01T10:00:00");
    put("d", "/x/d", "2026-12-01T10:00:00", true);
    fs.writeFileSync(path.join(trash, "files/d/-in side"), "x");
    const outside = path.join(root, "keep"); fs.mkdirSync(outside); fs.writeFileSync(path.join(outside, "k"), "k");
    fs.symlinkSync(outside, path.join(trash, "files/link"));
    const before = fs.statSync(path.join(trash, "info")).ino;
    assert.equal(sh(T.emptyArgv(trash)).status, 0);
    assert.equal(fs.statSync(path.join(trash, "info")).ino, before);
    assert.deepEqual(fs.readdirSync(path.join(trash, "files")), []);
    assert.deepEqual(fs.readdirSync(path.join(trash, "info")), []);
    assert.ok(fs.existsSync(path.join(outside, "k")), "a linked folder is not followed");
    fs.rmSync(root, { recursive: true });
});

test("what could not be deleted keeps its restore information, and a linked files folder is really emptied", () => {
    const { root, trash, put } = tree();
    const locked = path.join(trash, "files/locked"), names = () => [fs.readdirSync(path.join(trash, "files")).sort(), fs.readdirSync(path.join(trash, "info")).sort()];
    try {
        put("locked", "/x/locked", "2026-12-01T10:00:00", true);
        fs.writeFileSync(path.join(locked, "f"), "f");
        fs.chmodSync(locked, 0o555);
        put("-ok 1", "/x/ok", "2026-12-01T10:00:00");
        fs.writeFileSync(path.join(trash, "info/orphan.trashinfo"), "");
        assert.notEqual(sh(T.emptyArgv(trash)).status, 0);
        assert.deepEqual(names(), [["locked"], ["locked.trashinfo"]]);
        put("b", "/x/b", "2026-12-01T10:00:00");
        assert.notEqual(sh(T.purgeArgv(trash, ["locked", "b"])).status, 0);
        assert.deepEqual(names(), [["locked"], ["locked.trashinfo"]]);
        fs.chmodSync(locked, 0o755);
        assert.equal(sh(T.emptyArgv(trash)).status, 0);
        assert.deepEqual(names(), [[], []]);
        const big = path.join(root, "big"); fs.mkdirSync(big);
        fs.rmdirSync(path.join(trash, "files")); fs.symlinkSync(big, path.join(trash, "files"));
        put("c", "/x/c", "2026-12-01T10:00:00");
        assert.equal(sh(T.emptyArgv(trash)).status, 0);
        assert.deepEqual(names(), [[], []]);
        assert.deepEqual(fs.readdirSync(big), []);
        assert.ok(fs.lstatSync(path.join(trash, "files")).isSymbolicLink());
    } finally { if (fs.existsSync(locked)) fs.chmodSync(locked, 0o755); fs.rmSync(root, { recursive: true }); }
});
