const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawnSync } = require("node:child_process");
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
const unprivileged = process.getuid() === 0 ? ["setpriv", "--bounding-set=-all", "--inh-caps=-all", "--"] : [];
const sh = (argv) => { const a = unprivileged.concat(argv); return spawnSync(a[0], a.slice(1), { encoding: "utf8" }); };
const list = roots => T.parse(sh(["sh", "-c", T.LIST_SH, "sh", ...T.listArgs(roots)]).stdout);
const fold = x => x.toLowerCase();

test("listing: one entry per .trashinfo, path decoded, newest first", () => {
    const { root, trash, put } = tree();
    put("a.txt", path.join(root, "docs/a.txt"), "2026-12-01T10:00:00");
    put("Ảnh hè.png", encodeURI(path.join(root, "Ảnh hè.png")), "2026-12-10T08:30:00");
    put("old", path.join(root, "old"), "2026-01-01T00:00:00", true);
    const e = list([{ dir: trash, top: "/" }]);
    assert.deepEqual(e.map(x => x.name), ["Ảnh hè.png", "a.txt", "old"]);
    assert.equal(e[0].path, path.join(root, "Ảnh hè.png"));
    assert.equal(e[0].deleted, new Date(2026, 11, 10, 8, 30).getTime());
    assert.deepEqual(list([{ dir: path.join(root, "none/Trash"), top: "/" }]), []);
    fs.rmSync(root, { recursive: true });
});

test("parse: junk lines and entries without a path are skipped; a bad %-escape kept as is", () => {
    assert.deepEqual(T.parse(["I", "q", "Path=/before-any-trash", "T", "/t/Trash", "/", "I", "b", "Path=/a%ZZ", "I", "b", "Path=/second", "I", "c", "DeletionDate=2026-01-01T00:00:00", "F", "b", "f", "7", "junk", "I", "z", "Path=/after-junk"].join("\0")),
        [{ p: "/t/Trash/files/b", dir: "/t/Trash", name: "b", n: "a%ZZ", path: "/a%ZZ", deleted: 0, d: false, s: 7 }]);
});

test("restoreArgv: back to its place; refuses when something is there; odd names / paths refused", () => {
    const { root, trash, put } = tree();
    put("a.txt", path.join(root, "docs/a.txt"), "2026-12-01T10:00:00");
    const r = sh(T.restoreArgvs([{ dir: trash, name: "a.txt", path: path.join(root, "docs/a.txt") }])[0]);
    assert.equal(r.status, 0);
    assert.equal(fs.readFileSync(path.join(root, "docs/a.txt"), "utf8"), "a.txt");
    assert.ok(!fs.existsSync(path.join(trash, "info/a.txt.trashinfo")));
    put("a.txt", path.join(root, "docs/a.txt"), "2026-12-02T10:00:00");
    assert.notEqual(sh(T.restoreArgvs([{ dir: trash, name: "a.txt", path: path.join(root, "docs/a.txt") }])[0]).status, 0);
    assert.ok(fs.existsSync(path.join(trash, "files/a.txt")), "kept in the trash");
    for (const bad of [{ name: "../x", path: "/a" }, { name: "x", path: "rel" }, { name: "x", path: "/a/../b" }, { name: "", path: "/a" }, { name: "..", path: "/a" }])
        assert.deepEqual(T.restoreArgvs([{ dir: trash, ...bad }]), [], JSON.stringify(bad));
    assert.deepEqual(T.restoreArgvs([{ dir: "relative/Trash", name: "x", path: "/a" }]), []);
    fs.rmSync(root, { recursive: true });
});

test("emptyArgv / purgeArgv: only inside a …/Trash folder", () => {
    const { root, trash, put } = tree();
    put("a", "/x/a", "2026-12-01T10:00:00");
    put("b", "/x/b", "2026-01-01T10:00:00", true);
    put("c", "/x/c", "2026-01-02T10:00:00");
    assert.equal(sh(T.purgeArgvs([{ dir: trash, name: "b" }, { dir: trash, name: "c" }])[0]).status, 0);
    assert.deepEqual(fs.readdirSync(path.join(trash, "files")), ["a"]);
    assert.deepEqual(fs.readdirSync(path.join(trash, "info")), ["a.trashinfo"]);
    assert.deepEqual(T.purgeArgvs([{ dir: trash, name: "../../etc" }]), []);
    assert.deepEqual(T.purgeArgvs([]), []);
    assert.equal(sh(T.emptyArgv([trash])).status, 0);
    assert.deepEqual(fs.readdirSync(path.join(trash, "files")), []);
    assert.deepEqual(fs.readdirSync(path.join(trash, "info")), []);
    assert.equal(T.emptyArgv([root]), null, "not a Trash folder");
    assert.equal(T.emptyArgv(["/"]), null);
    fs.rmSync(root, { recursive: true });
});

test("expired: names deleted more than N days ago; 0 days = never; unknown date never", () => {
    const now = new Date(2026, 11, 15).getTime(), day = 86400000;
    const e = [{ name: "new", deleted: now - day }, { name: "old", deleted: now - 31 * day }, { name: "nodate", deleted: 0 }];
    assert.deepEqual(T.expired(e, now, 30).map(x => x.name), ["old"]);
    assert.deepEqual(T.expired(e, now, 0), []);
    assert.deepEqual(T.expired(e, now, 1).map(x => x.name), ["old"]);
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
    assert.equal(sh(T.emptyArgv([trash])).status, 0);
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
        assert.notEqual(sh(T.emptyArgv([trash])).status, 0);
        assert.deepEqual(names(), [["locked"], ["locked.trashinfo"]]);
        put("b", "/x/b", "2026-12-01T10:00:00");
        assert.notEqual(sh(T.purgeArgvs([{ dir: trash, name: "locked" }, { dir: trash, name: "b" }])[0]).status, 0);
        assert.deepEqual(names(), [["locked"], ["locked.trashinfo"]]);
        fs.chmodSync(locked, 0o755);
        assert.equal(sh(T.emptyArgv([trash])).status, 0);
        assert.deepEqual(names(), [[], []]);
        const big = path.join(root, "big"); fs.mkdirSync(big);
        fs.rmdirSync(path.join(trash, "files")); fs.symlinkSync(big, path.join(trash, "files"));
        put("c", "/x/c", "2026-12-01T10:00:00");
        assert.equal(sh(T.emptyArgv([trash])).status, 0);
        assert.deepEqual(names(), [[], []]);
        assert.deepEqual(fs.readdirSync(big), []);
        assert.ok(fs.lstatSync(path.join(trash, "files")).isSymbolicLink());
    } finally { if (fs.existsSync(locked)) fs.chmodSync(locked, 0o755); fs.rmSync(root, { recursive: true }); }
});

test("trash of every drive: found from the mounts, same folder counted once, relative paths start at the drive", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "trash-drives-")), uid = process.getuid();
    try {
        const home = path.join(d, "home/Trash"), a = path.join(d, "my disk"), b = path.join(d, "b"), mounts = path.join(d, "mounts");
        const put = (t, name, orig) => {
            for (const k of ["files", "info"]) fs.mkdirSync(path.join(t, k), { recursive: true });
            fs.writeFileSync(path.join(t, "files", name), name);
            fs.writeFileSync(path.join(t, "info", name + ".trashinfo"), `[Trash Info]\nPath=${orig}\nDeletionDate=2026-12-01T10:00:00\n`);
        };
        put(home, "h", "/x/h");
        put(path.join(a, ".Trash-" + uid), "a", "docs/%E1%BA%A3nh.txt");
        put(path.join(b, ".Trash", String(uid)), "b", "b.txt");
        put(path.join(d, "net/.Trash-" + uid), "n", "n.txt");
        fs.symlinkSync(b, path.join(d, "again"));
        fs.writeFileSync(mounts, [`/dev/sda1 ${a.replace(/ /g, "\\040")} btrfs rw 0 0`, `/dev/sdb1 ${b} ext4 rw 0 0`, `/dev/sdb1 ${d}/again ext4 rw 0 0`, `srv:/x ${d}/net nfs rw 0 0`, `/dev/sdc1 ${d}/none ext4 rw 0 0`].join("\n") + "\n");
        const roots = T.parseRoots(sh(T.rootsArgv(home, mounts)).stdout);
        assert.deepEqual(roots.map(r => r.top), ["/", a, b]);
        const e = list(roots);
        assert.deepEqual(e.map(x => x.path).sort(), ["/x/h", path.join(a, "docs/ảnh.txt"), path.join(b, "b.txt")].sort());
        assert.equal(sh(T.restoreArgvs(e.filter(x => x.name !== "h"))[0]).status, 0);
        assert.equal(fs.readFileSync(path.join(a, "docs/ảnh.txt"), "utf8"), "a");
        put(path.join(a, ".Trash-" + uid), "a2", "a2");
        assert.equal(sh(T.emptyArgv(roots.map(r => r.dir))).status, 0);
        assert.deepEqual(list(roots), []);
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("two items from one place: the chosen one comes back, the other stays and says why", () => {
    const { root, trash, put } = tree(), to = path.join(root, "a.txt");
    put("a.txt", to, "2026-12-01T10:00:00");
    put("a.2.txt", to, "2026-12-02T10:00:00");
    put("z", path.join(root, "z"), "2026-12-02T10:00:00");
    const e = list([{ dir: trash, top: "/" }]), by = n => e.find(x => x.name === n);
    assert.equal(by("a.2.txt").n, "a.txt");
    const r = sh(T.restoreArgvs([by("a.2.txt"), by("a.txt"), by("z")])[0]);
    assert.equal(r.status, 3);
    assert.match(r.stderr, /^exists: /);
    assert.equal(fs.readFileSync(to, "utf8"), "a.2.txt");
    assert.ok(fs.existsSync(path.join(root, "z")), "the rest still goes on");
    assert.deepEqual(list([{ dir: trash, top: "/" }]).map(x => x.name), ["a.txt"]);
    fs.rmSync(root, { recursive: true });
});

test("arrange: search by name, sort both ways; big selections are split into batches", () => {
    const e = [{ n: "B", path: "/1/B", deleted: 2, s: 5 }, { n: "a", path: "/2/a", deleted: 3, s: 9 }, { n: "C", path: "/0/C", deleted: 1, s: -1 }];
    const names = (q, key, desc) => T.arrange(e, q, { key, desc }, fold).map(x => x.n).join("");
    assert.equal(names("", "date", true), "aBC");
    assert.equal(names("", "size", false), "CBa");
    assert.equal(names("", "path", false), "CBa");
    assert.equal(names("b", "date", true), "B");
    const many = Array.from({ length: T.BATCH + 1 }, (_, i) => ({ dir: "/t/Trash", name: "n" + i, path: "/p/" + i }));
    assert.deepEqual([T.restoreArgvs(many).length, T.purgeArgvs(many).length], [2, 2]);
});

test("the separate test sessions only ever see their own trash, never the real one or another drive's", () => {
    const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
    assert.match(read("components/TrashCan.qml"), /T\.rootsArgv\(root\.dir, root\.only \? "\/dev\/null" : ""\)/);
    for (const f of ["dev/headless.sh", "scripts/smoke-tour.sh", "scripts/dev-nested.sh"]) assert.match(read(f), /SELL_TRASH_DIR=/, f);
    const { root, trash, put } = tree();
    put("a", "/x/a", "2026-12-01T10:00:00");
    assert.deepEqual(T.parseRoots(sh(T.rootsArgv(trash, "/dev/null")).stdout), [{ dir: trash, top: "/" }]);
    fs.rmSync(root, { recursive: true });
});

test("files dropped on Trash go to the trash as they are, whole folders included", () => {
    const O = require("../lib/fileops.js"), w = fs.readFileSync(path.join(__dirname, "../modules/apps/files/FilesWindow.qml"), "utf8");
    assert.deepEqual(O.dropPlan(["file:///home/u/a%20b.txt", "file:///top", "https://x/y"], "/", false).src, ["/home/u/a%20b.txt", "/top"]);
    assert.match(w, /if \(dir === FB\.TRASH\) \{ fileJobs\.trash\(O\.dropPlan\(urls, "\/", false\)\.src, true\); return; \}/);
});

test("a files folder that cannot be looked into: emptying fails and keeps every restore note; foreign files in info stay", () => {
    const { root, trash, put } = tree(), files = path.join(trash, "files");
    try {
        put("a", "/x/a", "2026-12-01T10:00:00");
        fs.writeFileSync(path.join(trash, "info/other"), "");
        for (const mode of [0o000, 0o600, 0o300]) {
            fs.chmodSync(files, mode);
            assert.notEqual(sh(T.emptyArgv([trash])).status, 0, mode.toString(8));
            assert.deepEqual(fs.readdirSync(path.join(trash, "info")).sort(), ["a.trashinfo", "other"], mode.toString(8));
        }
        fs.chmodSync(files, 0o700);
        assert.equal(sh(T.emptyArgv([trash])).status, 0);
        assert.deepEqual(fs.readdirSync(path.join(trash, "info")), ["other"]);
    } finally { fs.chmodSync(files, 0o700); fs.rmSync(root, { recursive: true }); }
});

test("odd names are listed, restored and deleted like any other: constructor, toString, __proto__, a line break, a tab, a unit separator", () => {
    const { root, trash, put } = tree(), names = ["constructor", "toString", "__proto__", "a\nb", "c\td", "e=f", "g\x1fh"];
    for (const n of names) put(n, encodeURI(path.join(root, "back", n)), "2026-12-01T10:00:00");
    const e = list([{ dir: trash, top: "/" }]);
    assert.deepEqual(e.map(x => x.name).sort(), names.slice().sort());
    assert.ok(e.every(x => x.s > 0 && x.path === path.join(root, "back", x.name)));
    assert.equal(sh(T.restoreArgvs(e.slice(0, 3))[0]).status, 0);
    assert.equal(sh(T.purgeArgvs(e.slice(3))[0]).status, 0);
    assert.deepEqual(fs.readdirSync(path.join(root, "back")).sort(), e.slice(0, 3).map(x => x.name).sort());
    assert.deepEqual([fs.readdirSync(path.join(trash, "files")), fs.readdirSync(path.join(trash, "info"))], [[], []]);
    fs.rmSync(root, { recursive: true });
});

test("holding Delete never answers its own question", () => {
    const s = fs.readFileSync(path.join(__dirname, "../modules/apps/files/TrashPane.qml"), "utf8");
    assert.match(s, /if \(k === Qt\.Key_Delete\) \{ if \(!e\.isAutoRepeat\) purging\(\); \}/);
});

test("the nested session also writes to its own trash: gio there, and restoring", () => {
    const n = fs.readFileSync(path.join(__dirname, "../scripts/dev-nested.sh"), "utf8");
    assert.match(n, /printf 'export PATH=%q:"\$PATH"\\n' "\$D\/bin"/);
    assert.match(n, /\[ "\$1" != trash \] \|\| export XDG_DATA_HOME=/);
    const { root, trash, put } = tree(), to = path.join(root, "back.txt");
    put("back.txt", to, "2026-12-01T10:00:00");
    const r = spawnSync("bash", [path.join(__dirname, "../scripts/trash-restore.sh"), to], { env: { PATH: process.env.PATH, HOME: path.join(root, "none"), SELL_TRASH_DIR: trash } });
    assert.equal(r.status, 0);
    assert.ok(fs.existsSync(to));
    fs.mkdirSync(path.join(root, "bin"));
    fs.writeFileSync(path.join(root, "bin/df"), `#!/bin/sh\necho Mounted\necho ${root}/disk\n`, { mode: 0o755 });
    const other = path.join(root, "disk/.Trash-" + process.getuid()), there = path.join(root, "disk/o.txt");
    for (const k of ["files", "info"]) fs.mkdirSync(path.join(other, k), { recursive: true });
    fs.writeFileSync(path.join(other, "files/o.txt"), "o");
    fs.writeFileSync(path.join(other, "info/o.txt.trashinfo"), "[Trash Info]\nPath=o.txt\nDeletionDate=2026-12-01T10:00:00\n");
    const run = env => spawnSync("bash", [path.join(__dirname, "../scripts/trash-restore.sh"), there], { env: { PATH: path.join(root, "bin") + ":" + process.env.PATH, HOME: path.join(root, "none"), ...env } }).status;
    assert.notEqual(run({ SELL_TRASH_DIR: trash }), 0);
    assert.ok(!fs.existsSync(there), "a test session leaves the trash of other drives alone");
    assert.equal(run({}), 0);
    assert.ok(fs.existsSync(there));
    fs.rmSync(root, { recursive: true });
});
