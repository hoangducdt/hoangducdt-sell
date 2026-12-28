const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

function box(t) {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-edit-"));
    t.after(() => fs.rmSync(d, { recursive: true, force: true }));
    const io = (args, input = "") => spawnSync("bash", [path.join(__dirname, "../scripts/edit-io.sh"), ...args], { input, env: { ...process.env, XDG_STATE_HOME: path.join(d, "state") } });
    const open = f => {
        const r = io(["open", f]);
        assert.equal(r.status, 0, r.stderr.toString());
        const s = r.stdout.toString(), n = s.indexOf("\n");
        const [enc, bom, stamp, may] = s.slice(0, n).split("\t");
        return { enc, bom, stamp, may, text: s.slice(n + 1) };
    };
    return { d, io, open, at: n => path.join(d, n) };
}
const vn = "Tiếng Việt: đường, ươn ướt\r\nhai\r\n";

test("open and save without a change keep every byte: UTF-8, BOM, UTF-16, Windows-1258", t => {
    const s = box(t);
    const w1258 = spawnSync("iconv", ["-f", "UTF-8", "-t", "WINDOWS-1258"], { input: vn }).stdout;
    const cases = { UTF_8: Buffer.from(vn), BOM: Buffer.from("\ufeff" + vn), LE: Buffer.from("\ufeff" + vn, "utf16le"), BE: Buffer.from("\ufeff" + vn, "utf16le").swap16(), OLD: w1258, EMPTY: Buffer.alloc(0) };
    for (const [name, bytes] of Object.entries(cases)) {
        const f = s.at(name);
        fs.writeFileSync(f, bytes);
        const o = s.open(f);
        assert.equal(o.text, name === "EMPTY" ? "" : vn, name + " " + o.enc);
        assert.equal(s.io(["save", f, o.enc, o.bom, o.stamp], o.text).status, 0, name);
        assert.deepEqual(fs.readFileSync(f), bytes, name);
    }
});

test("save keeps the mode, follows a link, keeps hard links together", t => {
    const s = box(t);
    fs.writeFileSync(s.at("real"), "a", { mode: 0o751 });
    fs.symlinkSync("real", s.at("link"));
    let o = s.open(s.at("link"));
    assert.equal(s.io(["save", s.at("link"), "UTF-8", "0", o.stamp], "b").status, 0);
    assert.ok(fs.lstatSync(s.at("link")).isSymbolicLink());
    assert.equal(fs.readFileSync(s.at("real"), "utf8"), "b");
    assert.equal(fs.statSync(s.at("real")).mode & 0o777, 0o751);
    fs.linkSync(s.at("real"), s.at("twin"));
    o = s.open(s.at("real"));
    assert.equal(s.io(["save", s.at("real"), "UTF-8", "0", o.stamp], "c").status, 0);
    assert.equal(fs.readFileSync(s.at("twin"), "utf8"), "c");
    assert.deepEqual(fs.readdirSync(s.d).filter(x => x.startsWith(".sell")), []);
});

test("a file changed outside is not written over unless asked", t => {
    const s = box(t), f = s.at("f");
    fs.writeFileSync(f, "one");
    const o = s.open(f);
    fs.writeFileSync(f, "two!");
    assert.equal(s.io(["save", f, "UTF-8", "0", o.stamp], "mine").status, 3);
    assert.equal(fs.readFileSync(f, "utf8"), "two!");
    const r = s.io(["save", f, "UTF-8", "0", "any"], "mine");
    assert.equal(r.status, 0);
    assert.equal(r.stdout.toString().trim(), s.open(f).stamp);
    fs.rmSync(f);
    assert.equal(s.io(["stamp", f]).stdout.toString().trim(), "none");
    assert.equal(s.open(f).stamp, "none");
});

test("nothing is lost when a save cannot work: missing letters, no right, not a file", t => {
    const s = box(t), f = s.at("f");
    fs.writeFileSync(f, "old");
    assert.equal(s.io(["save", f, "WINDOWS-1258", "0", "any"], "漢").status, 8);
    assert.equal(fs.readFileSync(f, "utf8"), "old");
    assert.equal(s.io(["save", s.d, "UTF-8", "0", "any"], "x").status, 7);
    assert.equal(s.io(["save", f, "EBCDIC", "0", "any"], "x").status, 2);
    if (process.getuid() !== 0) {
        fs.chmodSync(f, 0o444);
        assert.equal(s.open(f).may, "0");
        assert.equal(s.io(["save", f, "UTF-8", "0", "any"], "x").status, 6);
    }
    assert.deepEqual(fs.readdirSync(s.d).filter(x => x.startsWith(".sell")), []);
});

test("a program or a folder is not opened as text", t => {
    const s = box(t);
    fs.writeFileSync(s.at("bin"), Buffer.from([1, 2, 0, 3]));
    assert.equal(s.io(["open", s.at("bin")]).status, 4);
    assert.equal(s.io(["open", s.d]).status, 7);
});

test("copies not saved yet: only for their owner, no path as a name", t => {
    const s = box(t);
    assert.equal(s.io(["keep", "t1"], "draft\n").status, 0);
    const dir = s.at("state/hoangducdt/edit");
    assert.equal(fs.statSync(dir).mode & 0o777, 0o700);
    assert.equal(fs.statSync(path.join(dir, "t1")).mode & 0o777, 0o600);
    assert.equal(s.io(["kept", "t1"]).stdout.toString(), "draft\n");
    assert.equal(s.io(["drop", "t1"]).status, 0);
    assert.equal(s.io(["kept", "t1"]).status, 9);
    assert.equal(s.io(["start"]).stdout.toString(), "\n");
    s.io(["keep", "t2"], "x");
    s.io(["keep", "session.json"], "{}");
    assert.equal(s.io(["start"]).stdout.toString(), "t2 \n{}");
    for (const bad of ["../x", "", "a/b", ".x"]) assert.equal(s.io(["keep", bad], "x").status, 2, bad);
});

test("reading again in a chosen encoding; one that does not fit is refused; every encoding offered works", t => {
    const s = box(t), f = s.at("f");
    fs.writeFileSync(f, Buffer.from([0xe9, 0x0a]));
    assert.equal(s.io(["open", f, "WINDOWS-1251"]).stdout.toString().split("\n")[1], "й");
    assert.equal(s.io(["open", f, "UTF-8"]).status, 8);
    for (const enc of require("../lib/editor.js").ENCODINGS) {
        assert.equal(s.io(["save", f, enc, "0", "any"], "abc\n").status, 0, enc);
        assert.equal(s.io(["open", f, enc]).stdout.toString().split("\n")[1], "abc", enc);
    }
});

test("hex rows and sums", t => {
    const s = box(t), f = s.at("f");
    fs.writeFileSync(f, Buffer.concat([Buffer.alloc(16), Buffer.from("A>B")]));
    const h = require("../lib/editor.js").hexRows(s.io(["hex", f, "1", "5"]).stdout.toString(), 1);
    assert.deepEqual([h.size, h.rows], [19, [{ at: "00000010", hex: "41 3e 42", text: "A>B" }]]);
    assert.match(s.io(["sums"], "abc").stdout.toString(), /^md5 900150983cd24fb0d6963f7d28e17f72\nsha1 a9993e/);
});

test("save goes to the exact name, even one that ends in a line break", t => {
    const s = box(t);
    fs.writeFileSync(s.at("report"), "keep me");
    assert.equal(s.io(["save", s.at("report\n"), "UTF-8", "0", "any"], "new").status, 0);
    assert.equal(fs.readFileSync(s.at("report"), "utf8"), "keep me");
    assert.equal(fs.readFileSync(s.at("report\n"), "utf8"), "new");
});

test("a hard-linked file keeps its old text when writing it fails halfway", t => {
    const s = box(t), f = s.at("f"), old = "x".repeat(3000);
    fs.writeFileSync(f, old);
    fs.linkSync(f, s.at("twin"));
    fs.mkdirSync(s.at("bin"));
    fs.writeFileSync(s.at("bin/cat"), `#!/bin/sh\nif [ "$2" ] && [ ! -e "${s.at("failed")}" ] && [ "$(readlink /proc/$$/fd/1)" = "${f}" ]; then : > "${s.at("failed")}"; printf part; exit 1; fi\nexec /usr/bin/cat "$@"\n`, { mode: 0o755 });
    const r = spawnSync("bash", [path.join(__dirname, "../scripts/edit-io.sh"), "save", f, "UTF-8", "0", "any"], { input: "new text", env: { ...process.env, PATH: s.at("bin") + ":" + process.env.PATH } });
    assert.notEqual(r.status, 0);
    assert.ok(fs.existsSync(s.at("failed")));
    assert.equal(fs.readFileSync(s.at("twin"), "utf8"), old);
    assert.deepEqual(fs.readdirSync(s.d).filter(x => x.startsWith(".sell")), []);
});

test("a link pointed elsewhere while saving stops the save", t => {
    const s = box(t);
    fs.writeFileSync(s.at("A"), "a");
    fs.writeFileSync(s.at("B"), "b");
    fs.symlinkSync("A", s.at("link"));
    fs.mkdirSync(s.at("bin"));
    fs.writeFileSync(s.at("bin/sync"), `#!/bin/sh\nln -sfn B "${s.at("link")}"\n`, { mode: 0o755 });
    const r = spawnSync("bash", [path.join(__dirname, "../scripts/edit-io.sh"), "save", s.at("link"), "UTF-8", "0", "any"], { input: "new", env: { ...process.env, PATH: s.at("bin") + ":" + process.env.PATH } });
    assert.equal(r.status, 3);
    assert.deepEqual([fs.readFileSync(s.at("A"), "utf8"), fs.readFileSync(s.at("B"), "utf8")], ["a", "b"]);
});

test("a kept copy that cannot be read is told apart from an empty one", t => {
    const s = box(t);
    assert.equal(s.io(["keep", "t1"], "").status, 0);
    assert.equal(s.io(["kept", "t1"]).status, 0);
    assert.equal(s.io(["kept", "t2"]).status, 9);
});

test("rename never goes over another file; the write permission goes off and on", t => {
    const s = box(t);
    fs.writeFileSync(s.at("a"), "1"); fs.writeFileSync(s.at("b"), "2"); fs.symlinkSync("gone", s.at("dead"));
    assert.deepEqual(["b", "dead"].map(n => s.io(["rename", s.at("a"), s.at(n)]).status), [10, 10]);
    assert.equal(s.io(["rename", s.at("a"), s.at("-c d")]).status, 0);
    assert.deepEqual([fs.readFileSync(s.at("-c d"), "utf8"), fs.readFileSync(s.at("b"), "utf8"), fs.existsSync(s.at("a"))], ["1", "2", false]);
    assert.equal(s.io(["may", s.at("b"), "0"]).stdout.toString().trim(), process.getuid() ? "0" : "1");
    assert.equal(fs.statSync(s.at("b")).mode & 0o222, 0);
    assert.equal(s.io(["may", s.at("b"), "1"]).stdout.toString().trim(), "1");
});

test("a folder is listed with odd names; times; copies kept before saving stop at 20", t => {
    const s = box(t);
    fs.mkdirSync(s.at("in")); fs.mkdirSync(s.at("in/sub")); fs.writeFileSync(s.at("in/x\ty\nz"), ""); fs.symlinkSync("sub", s.at("in/link"));
    assert.deepEqual(s.io(["names", s.at("in")]).stdout.toString().split("\0").filter(x => x).sort(), ["d\tlink", "d\tsub", "f\tx\ty\nz"]);
    fs.utimesSync(s.at("in/sub"), 5, 7);
    assert.equal(s.io(["times", s.at("in/sub"), s.at("no")]).stdout.toString(), "7\n0\n");
    fs.writeFileSync(s.at("f"), "v");
    for (let i = 0; i < 22; i++) assert.equal(s.io(["backup", s.at("f")]).status, 0);
    assert.equal(fs.readdirSync(path.join(s.d, "state/hoangducdt/edit-backups" + fs.realpathSync(s.at("f")))).length, 20);
});

test("a save that must keep the old copy does not write when it cannot; an ordinary one still does", t => {
    const s = box(t);
    fs.writeFileSync(s.at("f"), "old");
    fs.mkdirSync(path.join(s.d, "state/hoangducdt"), { recursive: true });
    fs.writeFileSync(path.join(s.d, "state/hoangducdt/edit-backups"), "in the way");
    assert.notEqual(s.io(["save", s.at("f"), "UTF-8", "0", "any", "must"], "new").status, 0);
    assert.equal(fs.readFileSync(s.at("f"), "utf8"), "old");
    assert.equal(s.io(["save", s.at("f"), "UTF-8", "0", "any", "keep"], "new").status, 0);
    assert.equal(fs.readFileSync(s.at("f"), "utf8"), "new");
});
