const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../lib/scan.js");
const N = require("../lib/niri.js");

test("scan: niri's ScreenshotCaptured event → its path (\"\" when only copied); other events → null", () => {
    assert.equal(N.screenshotPath({ ScreenshotCaptured: { path: "/run/user/1000/sell-scan-1.png" } }), "/run/user/1000/sell-scan-1.png");
    assert.equal(N.screenshotPath({ ScreenshotCaptured: { path: null } }), "");
    assert.equal(N.screenshotPath({ WindowClosed: { id: 3 } }), null);
    assert.equal(N.screenshotPath(null), null);
});

test("scan: which tools exist — `command -v` lines → { qr, ocr }", () => {
    assert.deepEqual(S.tools("/usr/bin/zbarimg\n"), { qr: true, ocr: false });
    assert.deepEqual(S.tools("/usr/bin/zbarimg\n/usr/bin/tesseract\n"), { qr: true, ocr: true });
    assert.deepEqual(S.tools(""), { qr: false, ocr: false });
});

test("scan: the capture goes to our own file in the runtime dir, region UI without the pointer", () => {
    const a = S.captureArgv("/run/user/1000/sell-scan-7.png");
    assert.deepEqual(a, ["screenshot", "--show-pointer", "false", "--path", "/run/user/1000/sell-scan-7.png"]);
    assert.equal(S.capturePath("/run/user/1000", 7), "/run/user/1000/sell-scan-7.png");
});

test("scan: the reader keeps the file an argument (no shell text)", () => {
    for (const mode of ["qr", "ocr"]) {
        const a = S.readArgv(mode, "/run/u/a b'$(x).png");
        assert.equal(a[0], "sh");
        assert.ok(!a[2].includes("a b'$(x)"), "path must not be spliced into the script");
        assert.equal(a[a.length - 1], "/run/u/a b'$(x).png");
    }
    assert.match(S.readArgv("qr", "/f.png")[2], /zbarimg/);
    assert.match(S.readArgv("ocr", "/f.png")[2], /tesseract/);
});

test("scan: zbarimg result — exit 0 → the data (several codes one per line), exit 4 → nothing found, else error", () => {
    assert.deepEqual(S.result("qr", 0, "https://example.org\n"), { ok: true, text: "https://example.org" });
    assert.deepEqual(S.result("qr", 0, "A\nB\n"), { ok: true, text: "A\nB" });
    assert.deepEqual(S.result("qr", 4, ""), { ok: false, reason: "none" });
    assert.deepEqual(S.result("qr", 0, "\n"), { ok: false, reason: "none" });
    assert.deepEqual(S.result("qr", 1, ""), { ok: false, reason: "error" });
});

test("scan: tesseract result — form feed and trailing spaces dropped, blank runs collapsed; empty → nothing found", () => {
    assert.deepEqual(S.result("ocr", 0, "Hello  \nworld\n\n\n\nnext\n\f"), { ok: true, text: "Hello\nworld\n\nnext" });
    assert.deepEqual(S.result("ocr", 0, " \n\f"), { ok: false, reason: "none" });
    assert.deepEqual(S.result("ocr", 1, "x"), { ok: false, reason: "error" });
});

test("scan: notification preview is one line, cut at max chars", () => {
    assert.equal(S.preview("a\nb", 10), "a ⏎ b");
    assert.equal(S.preview("x".repeat(20), 10), "x".repeat(9) + "…");
});

test("scan: the newest capture stays (niri's notification shows it), earlier ones are removed", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), cp = require("node:child_process");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-scan-"));
    for (const n of [1, 2, 3]) fs.writeFileSync(S.capturePath(d, n), "x");
    fs.writeFileSync(path.join(d, "other.png"), "x");
    const a = S.readArgv("qr", S.capturePath(d, 3));
    const script = a[2].replace(/zbarimg[^;]*;/, "true;");    // no zbarimg needed for the cleanup
    cp.spawnSync(a[0], [a[1], script].concat(a.slice(3)));
    assert.deepEqual(fs.readdirSync(d).sort(), ["other.png", "sell-scan-3.png"]);
    fs.rmSync(d, { recursive: true });
});

test("scan: zbarimg's Latin-1 guess on UTF-8 bytes is undone; real Latin-1 / plain text kept", () => {
    assert.deepEqual(S.result("qr", 0, "láº§n 2: xin chÃ\u00a0o\n"), { ok: true, text: "lần 2: xin chào" });
    assert.deepEqual(S.result("qr", 0, "second\nä½\u00a0å¥½\n"), { ok: true, text: "second\n你好" });
    assert.deepEqual(S.result("qr", 0, "café\n"), { ok: true, text: "café" });    // é alone is not UTF-8
    assert.deepEqual(S.result("qr", 0, "lần\n"), { ok: true, text: "lần" });      // already decoded
});
