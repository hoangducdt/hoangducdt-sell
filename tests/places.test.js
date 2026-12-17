// 6.49: folders in the launcher — XDG user dirs (with English keywords, so "down" finds a
// localized Downloads), GTK bookmarks, the folders of recently opened files, mounted / mountable drives.
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../lib/places.js");

const H = "/home/u";

test("userDirs: XDG_*_DIR lines, $HOME expanded, quotes, comments; $HOME itself skipped", () => {
    const t = '# comment\nXDG_DOWNLOAD_DIR="$HOME/Tải về"\nXDG_MUSIC_DIR="$HOME/Music"\nXDG_PUBLICSHARE_DIR="$HOME/"\nXDG_PICTURES_DIR="/data/Ảnh"\nbad line\n';
    assert.deepEqual(P.userDirs(t, H), [
        { kind: "download", path: "/home/u/Tải về" },
        { kind: "music", path: "/home/u/Music" },
        { kind: "pictures", path: "/data/Ảnh" }]);
    assert.deepEqual(P.userDirs(null, H), []);
});

test("bookmarks: file:// URIs (percent-decoded), optional label; other schemes skipped", () => {
    const t = "file:///home/u/Code\nfile:///srv/My%20Games Trò chơi\nsftp://host/x\n\n";
    assert.deepEqual(P.bookmarks(t), [{ path: "/home/u/Code", label: "" }, { path: "/srv/My Games", label: "Trò chơi" }]);
});

test("frequent: the folders of recent files, most files first, at most n", () => {
    const rf = [{ path: "/a/x/1" }, { path: "/a/y/2" }, { path: "/a/x/3" }, { path: "/a/x/4" }, { path: "/a/y/5" }, { path: "/b/6" }];
    assert.deepEqual(P.frequent(rf, 2), ["/a/x", "/a/y"]);
});

test("list: home, user dirs, bookmarks, frequent, drives — once per path; keys to search by", () => {
    const l = P.list({
        home: H,
        dirs: [{ kind: "download", path: "/home/u/Tải về" }],
        bookmarks: [{ path: "/home/u/Code", label: "" }, { path: "/home/u/Tải về", label: "x" }],
        frequent: ["/home/u/Code", "/srv/www"],
        volumes: [{ name: "USB", mount: "/run/media/u/USB", path: "/dev/sdb1" }, { name: "Data", mount: "", path: "/dev/sdc1" }]
    });
    assert.deepEqual(l.map(p => p.kind + ":" + (p.path || p.dev)), ["home:/home/u", "download:/home/u/Tải về", "bookmark:/home/u/Code", "frequent:/srv/www", "drive:/run/media/u/USB", "drive:/dev/sdc1"]);
    assert.equal(l[1].title, "Tải về");
    assert.ok(l[1].keys.indexOf("downloads") >= 0, "English keyword for a localized folder");
    assert.equal(l[5].mounted, false);
    assert.equal(l[5].title, "Data");
});

// audit 10 R1#14: edge cases
test("edge: empty sources and invalid user directories", () => {
    assert.deepEqual(P.userDirs(null, H), []);
    assert.deepEqual(P.userDirs('XDG_OTHER_DIR="/data"\nXDG_MUSIC_DIR=""\nXDG_DESKTOP_DIR=relative', H), []);
    assert.deepEqual(P.bookmarks(null), []);
    assert.deepEqual(P.frequent(null), []);
    assert.deepEqual(P.frequent([null, {}, { path: "/file" }]), []);
    assert.deepEqual(P.list({}), []);
});

test("edge: root bookmark and unnamed drives use path labels once", () => {
    const volumes = [{}, { path: "/dev/a" }, { path: "/dev/a" }, { path: "/dev/b", mount: "/media/B" }];
    const rows = P.list({ bookmarks: P.bookmarks("file:///"), volumes });
    assert.deepEqual(rows.map(r => [r.title, r.path]), [["/", "/"], ["a", ""], ["B", "/media/B"]]);
});

// audit 10 R1#14 (found by the edge tests): a recent file with no folder in its path made "report.pd"
test("frequent: a path with no folder is skipped (not cut to a wrong folder)", () => {
    assert.deepEqual(require("../lib/places.js").frequent([{ path: "report.pdf" }, { path: "/a/b.txt" }]), ["/a"]);
});
