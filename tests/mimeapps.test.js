// 6.23: default apps per file kind and for any MIME type (Settings → Apps).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { execFileSync } = require("node:child_process");
const M = require("../lib/mimeapps.js");

test("built-in kinds: the asked ones exist, each with MIME types", () => {
    for (const k of ["browser", "files", "mail", "video", "image", "pdf", "music", "text"]) {
        const kind = M.kind(k);
        assert.ok(kind && kind.mimes.length > 0, k);
        assert.ok(kind.mimes.every(M.validMime), k);
    }
    assert.equal(M.kind("pdf").mimes[0], "application/pdf");
    assert.equal(M.kind("nope"), null);
});

test("validMime: type/subtype only, never an option or a path", () => {
    for (const ok of ["application/pdf", "x-scheme-handler/steam", "application/vnd.oasis.opendocument.text", "image/svg+xml", "text/x-c++src"])
        assert.ok(M.validMime(ok), ok);
    for (const bad of ["", "pdf", "-x/y", "a/b/c", "a/ b", "../x", "a/", "/b", "a/b;c", "x".repeat(130) + "/y"])
        assert.ok(!M.validMime(bad), bad);
    assert.equal(M.normalizeMime("  Application/PDF "), "application/pdf");
});

test("setArgv: xdg-mime default <id>.desktop <mimes>; refuses odd ids and MIME types", () => {
    assert.deepEqual(M.setArgv("org.gnome.Evince", ["application/pdf"]), ["xdg-mime", "default", "org.gnome.Evince.desktop", "application/pdf"]);
    assert.deepEqual(M.setArgv("mpv.desktop", ["audio/mpeg", "audio/flac"]), ["xdg-mime", "default", "mpv.desktop", "audio/mpeg", "audio/flac"]);
    assert.equal(M.setArgv("-x", ["application/pdf"]), null);
    assert.equal(M.setArgv("a/b", ["application/pdf"]), null);
    assert.equal(M.setArgv("mpv", ["bad"]), null);
    assert.equal(M.setArgv("mpv", []), null);
});

test("custom list: add normalises, skips duplicates and built-in-only checks; remove", () => {
    assert.deepEqual(M.addCustom([], " Application/X-Foo "), ["application/x-foo"]);
    assert.deepEqual(M.addCustom(["application/x-foo"], "application/x-foo"), ["application/x-foo"]);
    assert.deepEqual(M.addCustom(["a/b"], "not a mime"), ["a/b"]);
    assert.deepEqual(M.addCustom(null, "a/b"), ["a/b"]);
    assert.deepEqual(M.removeCustom(["a/b", "c/d"], "a/b"), ["c/d"]);
    assert.deepEqual(M.customList(["a/b", 3, "bad", "c/d"]), ["a/b", "c/d"]);
    assert.deepEqual(M.customList(undefined), []);
});

test("candidates: visible apps of the category or that declare the MIME type, sorted by name", () => {
    const apps = [
        { id: "org.gnome.Evince", name: "Evince", categories: ["Office", "Viewer"] },
        { id: "zathura", name: "Zathura", categories: [] },
        { id: "gimp", name: "GIMP", categories: ["Graphics"] },
        { id: "okular", name: "Okular", categories: ["Office"] }
    ];
    const ids = M.candidates(apps, "", ["zathura.desktop", "org.gnome.Evince.desktop"]).map(a => a.id);
    assert.deepEqual(ids, ["org.gnome.Evince", "zathura"]);
    assert.deepEqual(M.candidates(apps, "Graphics", []).map(a => a.id), ["gimp"]);
    assert.deepEqual(M.candidates(apps, "Office", ["zathura.desktop"]).map(a => a.id), ["org.gnome.Evince", "okular", "zathura"]);
});

test("parseHandlers: unique desktop ids, first (user) one wins", () => {
    assert.deepEqual(M.parseHandlers("a.desktop\nkde-okular.desktop\n\na.desktop\nnot-an-id\n"), ["a.desktop", "kde-okular.desktop"]);
});

test("HANDLERS_SH: lists the desktop files that declare exactly that MIME type, ids per XDG", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "mimeapps-"));
    const user = path.join(root, "home/applications"), sys = path.join(root, "usr/applications");
    fs.mkdirSync(path.join(sys, "kde"), { recursive: true });
    fs.mkdirSync(user, { recursive: true });
    const w = (f, mt) => fs.writeFileSync(f, `[Desktop Entry]\nName=x\nMimeType=${mt}\n`);
    w(path.join(sys, "evince.desktop"), "application/pdf;image/tiff;");
    w(path.join(sys, "kde/okular.desktop"), "application/x-pdf;application/pdf");
    w(path.join(sys, "fake.desktop"), "application/pdfx;xapplication/pdf;");
    w(path.join(user, "zathura.desktop"), "application/pdf;");
    fs.writeFileSync(path.join(sys, "nomime.desktop"), "[Desktop Entry]\nName=y\n");
    const out = execFileSync("sh", ["-c", M.HANDLERS_SH, "sh", "application/pdf"],
        { env: { PATH: process.env.PATH, XDG_DATA_HOME: path.join(root, "home"), XDG_DATA_DIRS: path.join(root, "usr") }, encoding: "utf8" });
    fs.rmSync(root, { recursive: true });
    assert.deepEqual(M.parseHandlers(out).sort(), ["evince.desktop", "kde-okular.desktop", "zathura.desktop"]);
});
