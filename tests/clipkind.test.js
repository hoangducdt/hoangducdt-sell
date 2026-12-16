// 6.51: clipboard previews by kind + actions by pattern (URL → QR, phone number → send to the phone).
const test = require("node:test");
const assert = require("node:assert/strict");
const K = require("../lib/clipkind.js");

test("classify: url, email, phone, colour, file, code, text", () => {
    assert.deepEqual(K.classify("  https://example.com/a?b=1 "), { kind: "url", value: "https://example.com/a?b=1", host: "example.com" });
    assert.equal(K.classify("www.example.com").kind, "text", "no scheme: plain text");
    assert.deepEqual(K.classify("lan@example.vn"), { kind: "email", value: "lan@example.vn" });
    assert.deepEqual(K.classify("+84 912 345 678"), { kind: "phone", value: "+84912345678" });
    assert.equal(K.classify("0912-345-678").value, "0912345678");
    assert.equal(K.classify("2026-12-16").kind, "text", "a date is no phone number");
    assert.deepEqual(K.classify("#7FA9CC"), { kind: "color", value: "#7fa9cc", rgb: "rgb(127, 169, 204)", from: "hex" });
    assert.equal(K.classify("#abc").value, "#aabbcc");
    assert.deepEqual(K.classify("rgb(255, 0, 10)"), { kind: "color", value: "#ff000a", rgb: "rgb(255, 0, 10)", from: "rgb" });
    assert.deepEqual(K.classify("/home/u/a b.txt"), { kind: "file", value: "/home/u/a b.txt" });
    assert.equal(K.classify("file:///home/u/a%20b.txt").value, "/home/u/a b.txt");
    const js = K.classify("function f(x) {\n  return x + 1;\n}");
    assert.equal(js.kind, "code"); assert.equal(js.lang, "js"); assert.equal(js.lines, 3);
    assert.equal(K.classify("def f(x):\n    return x").lang, "python");
    assert.equal(K.classify('{\n  "a": 1\n}').lang, "json");
    assert.equal(K.classify("#!/bin/sh\necho hi").lang, "shell");
    assert.equal(K.classify("Xin chào\nhẹn gặp lại").kind, "text");
    assert.equal(K.classify("").kind, "text");
});

test("action: what Ctrl+Enter does per kind (argv / copy), QR only for a url", () => {
    assert.deepEqual(K.action(K.classify("https://a.vn")), { label: "Mở link", argv: ["xdg-open", "https://a.vn"] });
    assert.deepEqual(K.action(K.classify("a@b.vn")), { label: "Viết thư", argv: ["xdg-open", "mailto:a@b.vn"] });
    assert.equal(K.action(K.classify("+84 912 345 678")).label, "Gửi sang điện thoại");
    assert.deepEqual(K.action(K.classify("+84 912 345 678")).argv.slice(-1), ["+84912345678"]);
    assert.deepEqual(K.action(K.classify("#7fa9cc")), { label: "Chép dạng rgb()", copy: "rgb(127, 169, 204)" });
    assert.deepEqual(K.action(K.classify("rgb(1, 2, 3)")), { label: "Chép dạng hex", copy: "#010203" });
    assert.deepEqual(K.action(K.classify("/tmp/x")), { label: "Mở tệp", argv: ["xdg-open", "/tmp/x"] });
    assert.equal(K.action(K.classify("hello")), null);
    assert.deepEqual(K.qrArgv("https://a.vn", "/c/qr.png").slice(3), ["sh", "/c/qr.png", "https://a.vn"]);
    assert.ok(K.whole("https://a.vn"));
    assert.ok(!K.whole("https://a.vn/very-long…"));
    assert.ok(!K.whole("x".repeat(100)));
});
