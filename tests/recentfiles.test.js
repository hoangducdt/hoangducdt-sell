const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../lib/recentfiles.js");
const L = require("../lib/launcher.js");

const bm = (href, mod, mime, vis) =>
    `  <bookmark href="${href}" added="2026-01-01T00:00:00Z" modified="${mod}" visited="${vis || mod}">\n` +
    `    <info>\n      <metadata owner="http://freedesktop.org">\n        <mime:mime-type type="${mime}"/>\n` +
    `      </metadata>\n    </info>\n  </bookmark>\n`;
const xbel = '<?xml version="1.0" encoding="UTF-8"?>\n<xbel version="1.0">\n' +
    bm("file:///home/u/Docs/a%20b.pdf", "2026-12-01T10:00:00.5Z", "application/pdf") +
    bm("https://example.com/x", "2026-12-03T10:00:00Z", "text/html") +
    bm("file:///home/u/Pics/c%C3%A1.png", "2026-12-02T10:00:00Z", "image/png") +
    bm("file:///home/u/R%26D/n&amp;m.txt", "2026-11-30T10:00:00Z", "text/plain", "2026-12-02T12:00:00Z") +
    bm("file:///home/u/bad%E0%A4", "2026-12-02T09:00:00Z", "text/plain") +
    bm("file:///home/u/proj", "2026-11-01T00:00:00Z", "inode/directory") +
    '<bookmark href="file:///broken" modified="not a date">\n' +
    "</xbel>\n";

test("recentfiles: local files only, newest (modified/visited) first, decoded, at most `max`", () => {
    const l = R.parse(xbel, 10);
    assert.deepEqual(l.map(x => x.path), ["/home/u/R&D/n&m.txt", "/home/u/Pics/cá.png", "/home/u/Docs/a b.pdf", "/home/u/proj"]);
    assert.equal(l[1].name, "cá.png");
    assert.equal(l[1].dir, "/home/u/Pics");
    assert.equal(l[1].mime, "image/png");
    assert.equal(l[1].time, Date.parse("2026-12-02T10:00:00Z"));
    assert.equal(R.parse(xbel, 2).length, 2);
    assert.deepEqual(R.parse("", 5), []);
    assert.deepEqual(R.parse("<xbel><bookmark", 5), []);
});

test("recentfiles: the same file listed twice appears once (the newest)", () => {
    const x = "<xbel>" + bm("file:///a/x.txt", "2026-01-01T00:00:00Z", "text/plain") + bm("file:///a/x.txt", "2026-02-01T00:00:00Z", "text/plain") + "</xbel>";
    const l = R.parse(x, 10);
    assert.equal(l.length, 1);
    assert.equal(l[0].time, Date.parse("2026-02-01T00:00:00Z"));
});

test("recentfiles: an icon per MIME family", () => {
    assert.equal(R.iconFor("image/png"), "image");
    assert.equal(R.iconFor("video/mp4"), "movie");
    assert.equal(R.iconFor("audio/flac"), "music_note");
    assert.equal(R.iconFor("application/pdf"), "picture_as_pdf");
    assert.equal(R.iconFor("inode/directory"), "folder");
    assert.equal(R.iconFor("text/plain"), "description");
    assert.equal(R.iconFor("application/zip"), "folder_zip");
    assert.equal(R.iconFor(""), "draft");
});

test("recentfiles: opening runs xdg-open with the path as one argument (no shell)", () => {
    assert.deepEqual(R.openArgv("/a/b c;rm.txt"), ["xdg-open", "/a/b c;rm.txt"]);
    assert.deepEqual(R.openArgv("/a/-x"), ["xdg-open", "/a/-x"]);
});

test("launcher: the * prefix lists recent files", () => {
    assert.deepEqual(L.parsePrefix("*report"), { mode: "files", term: "report" });
    assert.ok(L.PROVIDERS.some(p => p.prefix === "*" && p.mode === "files"));
});

test("recentfiles: launcher ranking keeps newest first on an empty search (boost = time; a 0 boost sorts by name)", () => {
    const Fz = require("../lib/fuzzy.js");
    const l = R.parse(xbel, 10);
    const keys = f => [f.name, f.dir];
    assert.notDeepEqual(Fz.rank("", l, keys, () => 0).map(f => f.path), l.map(f => f.path));
    assert.deepEqual(Fz.rank("", l, keys, f => f.time).map(f => f.path), l.map(f => f.path));
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/launcher/Launcher.qml"), "utf8");
    assert.match(src, /Fz\.rank\(term, RecentFiles\.list, f => \[f\.name, f\.dir\], f => f\.time\)/);
});

test("recent files policy is read from gsettings; the empty list parses to nothing (6.165.8)", () => {
    const X = require("../lib/recentfiles.js");
    assert.deepEqual(X.parsePolicy("org.gnome.desktop.privacy recent-files-max-age 30\norg.gnome.desktop.privacy remember-recent-files false\n"), { remember: false, days: 30 });
    assert.deepEqual(X.parsePolicy("org.gnome.desktop.privacy recent-files-max-age -1\norg.gnome.desktop.privacy remember-recent-files true\n"), { remember: true, days: -1 });
    assert.equal(X.parsePolicy("No such schema"), null);
    assert.deepEqual(X.parse(X.EMPTY, 10), []);
});

test("a list with only web entries is not empty, and is cleared or reported (audit 12 R1#12, R1#23)", () => {
    const X = require("../lib/recentfiles.js"), fs = require("node:fs"), path = require("node:path");
    const xml = '<xbel><bookmark href="https://a/"></bookmark></xbel>';
    assert.deepEqual([X.parse(xml, 5).length, X.count(xml), X.count(X.EMPTY)], [0, 1, 0]);
    const q = fs.readFileSync(path.join(__dirname, "../services/RecentFiles.qml"), "utf8");
    assert.doesNotMatch(q, /execDetached\(\["gsettings"/);
    assert.match(q, /onSaveFailed: /);
    assert.doesNotMatch(q.slice(q.indexOf("function clear("), q.indexOf("function open(")), /list = /);
});

test("the trash entries stay under their own heading (audit 12 R3#9)", () => {
    const fs = require("node:fs"), path = require("node:path");
    const q = fs.readFileSync(path.join(__dirname, "../modules/settings/pages/GeneralPage.qml"), "utf8");
    assert.ok(q.indexOf("trash.autoDays") < q.indexOf('SectionTitle { text: "Tệp gần đây" }'));
});
