const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../lib/dashpins.js");

// 6.74: pinned folders / files and command shortcuts on the dashboard
test("fromPath: label = the name, icon by kind; ~ and trailing / handled", () => {
    assert.deepEqual(P.fromPath("/home/u/Downloads/", true), { kind: "path", label: "Downloads", icon: "folder", target: "/home/u/Downloads" });
    assert.equal(P.fromPath("/home/u/a/report.pdf", false).icon, "picture_as_pdf");
    assert.equal(P.fromPath("/x/photo.JPG", false).icon, "image");
    assert.equal(P.fromPath("/x/song.flac", false).icon, "music_note");
    assert.equal(P.fromPath("/x/notes", false).icon, "description");
    assert.equal(P.fromPath("/", true).label, "/");
    assert.equal(P.fromPath("", true), null);
    assert.equal(P.fromPath("relative/x", true), null);
});

test("fromCommand: label defaults to the first word", () => {
    assert.deepEqual(P.fromCommand("  kitty -e btop ", ""), { kind: "cmd", label: "kitty", icon: "terminal", target: "kitty -e btop" });
    assert.equal(P.fromCommand("x", " Mine ").label, "Mine");
    assert.equal(P.fromCommand("   ", "a"), null);
});

test("clean: drops broken entries and repeats, keeps at most MAX", () => {
    const a = P.fromPath("/a", true), b = P.fromCommand("ls", "");
    assert.deepEqual(P.clean([a, null, { kind: "x" }, b, Object.assign({}, a), { kind: "path", target: "rel" }]), [a, b]);
    assert.equal(P.clean(Array.from({ length: 40 }, (_, i) => P.fromPath("/p" + i, true))).length, P.MAX);
    assert.deepEqual(P.clean("junk"), []);
});

test("add / remove / move", () => {
    const a = P.fromPath("/a", true), b = P.fromPath("/b", false), c = P.fromCommand("ls", "");
    assert.deepEqual(P.add([a], b), [a, b]);
    assert.deepEqual(P.add([a, b], Object.assign({}, a)), [a, b]);        // already there
    assert.deepEqual(P.remove([a, b, c], 1), [a, c]);
    assert.deepEqual(P.move([a, b, c], 2, -1), [a, c, b]);
    assert.deepEqual(P.move([a, b, c], 0, -1), [a, b, c]);
});

test("argv: a path opens with xdg-open (the path is absolute: never an option), a command through sh", () => {
    assert.deepEqual(P.argv(P.fromPath("/a b/-x", true)), ["xdg-open", "/a b/-x"]);
    assert.deepEqual(P.argv(P.fromCommand("echo hi", "")), ["sh", "-c", "echo hi"]);
    assert.equal(P.argv({ kind: "path", target: "rel" }), null);
    assert.equal(P.argv(null), null);
});
