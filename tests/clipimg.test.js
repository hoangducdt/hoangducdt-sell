const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../lib/clipimg.js");

test("ext: the image type from cliphist's preview", () => {
    assert.equal(C.ext("[[ binary data 12 KiB png 800x600 ]]"), "png");
    assert.equal(C.ext("[[ binary data 3 MiB jpeg 4000x3000 ]]"), "jpg");
    assert.equal(C.ext("[[ binary data 1 KiB webp 10x10 ]]"), "webp");
    assert.equal(C.ext("whatever"), "png");
    assert.equal(C.ext(undefined), "png");
});

test("tools: one annotator (satty before swappy), then image editors present", () => {
    assert.deepEqual(C.tools({ satty: true, swappy: true, gimp: true }).map(t => t.id), ["satty", "gimp"]);
    assert.deepEqual(C.tools({ swappy: true, krita: true }).map(t => t.id), ["swappy", "krita"]);
    assert.deepEqual(C.tools({}).map(t => t.id), []);
    assert.deepEqual(C.tools(null), []);
    for (const t of C.tools({ satty: true, gimp: true, krita: true })) assert.ok(t.icon && t.label);
});

test("openArgv: copies the cached image to a named file, then runs the tool on it", () => {
    const a = C.openArgv("satty", "/c/clip/7.img", "/run/u/sell-clip-7.png");
    assert.deepEqual(a.slice(0, 2), ["sh", "-c"]);
    assert.deepEqual(a.slice(3), ["/c/clip/7.img", "/run/u/sell-clip-7.png", "satty", "--filename", "/run/u/sell-clip-7.png"]);
    assert.deepEqual(C.openArgv("swappy", "a", "b").slice(5), ["swappy", "-f", "b"]);
    assert.deepEqual(C.openArgv("gimp", "a", "b").slice(5), ["gimp", "b"]);
    assert.deepEqual(C.openArgv("nope", "a", "b"), []);
    assert.deepEqual(C.openArgv("gimp", "", "b"), []);
});

test("openArgv: the shell snippet copies, then execs the rest", () => {
    const { execFileSync } = require("node:child_process");
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "clipimg-"));
    fs.writeFileSync(path.join(d, "a.img"), "PNG");
    const a = C.openArgv("gimp", path.join(d, "a.img"), path.join(d, "b.png"));
    a.splice(5, 1, "cat");                       // run cat instead of gimp
    assert.equal(execFileSync(a[0], a.slice(1)).toString(), "PNG");
    fs.rmSync(d, { recursive: true });
});

test("fileName: per entry id, in the runtime dir", () => {
    assert.equal(C.fileName("/run/u", "sell", { id: "42", preview: "[[ binary data 1 KiB jpeg 1x1 ]]" }), "/run/u/sell-clip-42.jpg");
});
