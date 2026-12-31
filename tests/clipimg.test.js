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

test("tools: the built-in annotator unless the screenshot editor setting says external (then satty before swappy, built-in when neither), then image editors present", () => {
    assert.deepEqual(C.tools({}).map(t => t.id), ["annotate"], "drawing on a picture needs nothing installed");
    assert.deepEqual(C.tools(null).map(t => t.id), ["annotate"]);
    assert.deepEqual(C.tools({ satty: true, swappy: true, gimp: true }).map(t => t.id), ["annotate", "gimp"]);
    assert.deepEqual(C.tools({ satty: true, swappy: true, gimp: true }, "external").map(t => t.id), ["satty", "gimp"]);
    assert.deepEqual(C.tools({ swappy: true, krita: true }, "external").map(t => t.id), ["swappy", "krita"]);
    assert.deepEqual(C.tools({}, "external").map(t => t.id), ["annotate"]);
    for (const t of C.tools({ satty: true, gimp: true, krita: true })) assert.ok(t.icon && t.label);
    assert.deepEqual(C.openArgv("annotate", "/c/7.img", "/run/u/sell-clip-7.png").slice(3), ["/c/7.img", "/run/u/sell-clip-7.png", "true"], "the built-in one only needs the file written");
    const svc = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/Clipboard.qml"), "utf8");
    assert.match(svc, /readonly property var imageTools: CI\.tools\(imageHave, Config\.get\("screenshot\.editor", "builtin"\)\)/);
    assert.match(svc, /onExited: code => \{ if \(code === 0 && imgWriter\.target\) Screenshot\.annotate\(imgWriter\.target\); \}/);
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
    a.splice(5, 1, "cat");
    assert.equal(execFileSync(a[0], a.slice(1)).toString(), "PNG");
    fs.rmSync(d, { recursive: true });
});

test("fileName: per entry id, in the runtime dir", () => {
    assert.equal(C.fileName("/run/u", "sell", { id: "42", preview: "[[ binary data 1 KiB jpeg 1x1 ]]" }), "/run/u/sell-clip-42.jpg");
});

test("no optional group installs an outside annotator: the shell draws on pictures itself", () => {
    const names = require("node:fs").readFileSync(require("node:path").join(__dirname, "../packages/optional.txt"), "utf8").split("\n").map(l => l.replace(/#.*/, "").trim());
    assert.deepEqual(names.filter(n => ["swappy", "satty"].includes(n)), []);
});
