const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../lib/storage.js");

const HOME = "/home/u";

test("duArgv / bigArgv: low priority, one filesystem, time-limited, the home as an argument", () => {
    const d = S.duArgv(HOME);
    assert.deepEqual(d.slice(0, 7), ["timeout", "120", "nice", "-n", "19", "ionice", "-c3"]);
    assert.ok(d.includes("-x") && d.includes("-d1") && d.includes("-B1"));
    assert.equal(d[d.length - 1], HOME);
    const b = S.bigArgv(HOME);
    assert.ok(b.includes("-xdev") && b.includes("+100M"));
    assert.equal(b[b.indexOf("find") + 1], HOME);
    assert.equal(S.duArgv("relative"), null);
    assert.equal(S.bigArgv("/a\nb"), null);
});

test("parseDu: the folders under the home, biggest first, without the home's own total; at most 12", () => {
    const t = ["123\t/home/u/.cache", "999\t/home/u/Videos", "5\t/home/u/a b", "2000\t/home/u", "junk", "7\t/elsewhere"].join("\n");
    assert.deepEqual(S.parseDu(t, HOME), [
        { path: "/home/u/Videos", name: "Videos", bytes: 999 },
        { path: "/home/u/.cache", name: ".cache", bytes: 123 },
        { path: "/home/u/a b", name: "a b", bytes: 5 }
    ]);
    assert.equal(S.parseDu(Array.from({ length: 20 }, (_, i) => i + "\t/home/u/d" + i).join("\n"), HOME).length, 12);
});

test("parseBig: size + path lines, biggest first, at most 15; the folder of each", () => {
    const t = ["104857600\t/home/u/x.iso", "209715200\t/home/u/Videos/a b.mkv", "oops", "1\trelative"].join("\n");
    assert.deepEqual(S.parseBig(t), [
        { path: "/home/u/Videos/a b.mkv", name: "a b.mkv", dir: "/home/u/Videos", bytes: 209715200 },
        { path: "/home/u/x.iso", name: "x.iso", dir: "/home/u", bytes: 104857600 }
    ]);
});

test("parseJournal: journalctl --disk-usage → bytes", () => {
    assert.equal(S.parseJournal("Archived and active journals take up 49.6M in the file system."), Math.round(49.6 * 1024 ** 2));
    assert.equal(S.parseJournal("… take up 1.2G in the file system."), Math.round(1.2 * 1024 ** 3));
    assert.equal(S.parseJournal("… take up 512.0K in …"), 512 * 1024);
    assert.equal(S.parseJournal("nothing"), -1);
});

test("parseSize: du -sB1 → bytes, -1 when unreadable", () => {
    assert.equal(S.parseSize("10093527040\t/var/cache/pacman/pkg\n"), 10093527040);
    assert.equal(S.parseSize(""), -1);
});

test("cleanups: pacman cache keeps the newest version (pkexec), journal to 100 MB (pkexec), thumbnails in the home", () => {
    assert.deepEqual(S.cleanArgv("pacman", HOME), ["pkexec", "paccache", "-rk1"]);
    assert.deepEqual(S.cleanArgv("journal", HOME), ["pkexec", "journalctl", "--vacuum-size=100M"]);
    assert.deepEqual(S.cleanArgv("thumbs", HOME), ["rm", "-rf", "--", "/home/u/.cache/thumbnails"]);
    assert.equal(S.cleanArgv("thumbs", "/"), null);
    assert.equal(S.cleanArgv("nope", HOME), null);
    assert.deepEqual(S.sizeArgv("thumbs", HOME), ["du", "-sB1", "--", "/home/u/.cache/thumbnails"]);
    assert.deepEqual(S.sizeArgv("pacman", HOME), ["du", "-sB1", "--", "/var/cache/pacman/pkg"]);
    assert.deepEqual(S.sizeArgv("journal", HOME), ["journalctl", "--disk-usage"]);
});

test("human: bytes in KB / MB / GB (1024 steps)", () => {
    assert.equal(S.human(0), "0 B");
    assert.equal(S.human(1536), "1.5 KB");
    assert.equal(S.human(10093527040), "9.4 GB");
    assert.equal(S.human(250 * 1024 ** 2), "250 MB");
});
