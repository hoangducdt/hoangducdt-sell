const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../lib/barcode.js");

test("barcode: kinds — QR, Code 128, EAN-13, Data Matrix, PDF417 (zint names)", () => {
    assert.deepEqual(B.KINDS.map(k => k.id), ["qr", "code128", "ean13", "datamatrix", "pdf417"]);
    assert.deepEqual(B.KINDS.map(k => k.zint), ["QRCODE", "CODE128", "EANX", "DATAMATRIX", "PDF417"]);
});

test("barcode: input checks before running zint", () => {
    assert.equal(B.check("qr", ""), "empty");
    assert.equal(B.check("qr", "Xin chào ✓"), "");
    assert.equal(B.check("qr", "x".repeat(2001)), "long");
    assert.equal(B.check("ean13", "123456789012"), "");
    assert.equal(B.check("ean13", "1234567890128"), "");
    assert.equal(B.check("ean13", "12345"), "ean");
    assert.equal(B.check("ean13", "12345678901a"), "ean");
    assert.equal(B.check("code128", "Hello-128"), "");
    assert.equal(B.check("code128", "Đức"), "latin1");
    assert.equal(B.check("nope", "x"), "kind");
});

test("barcode: zint argv — text on stdin (never argv), UTF-8 ECI for 2D codes, colours, output path", () => {
    const a = B.argv("qr", "/run/u/sell/code.png", "#112233", "#ffffff");
    assert.deepEqual(a, ["zint", "-b", "QRCODE", "--eci=26", "--scale=8", "--fg=112233", "--bg=FFFFFF", "-i", "-", "-o", "/run/u/sell/code.png"]);
    const e = B.argv("ean13", "/o.png", "#000000", "#ffffff");
    assert.ok(!e.some(x => /eci/.test(x)));
    assert.ok(e.includes("EANX"));
    assert.deepEqual(B.argv("qr", "/o.png", "red; rm", "#fff"), ["zint", "-b", "QRCODE", "--eci=26", "--scale=8", "-i", "-", "-o", "/o.png"]);   // bad colours dropped
});

test("barcode: zint's error line; a save name by time", () => {
    assert.equal(B.error("Error 284: Invalid character at position 1 in input (digits and \"+\" or space only)\n"), "Invalid character at position 1 in input (digits and \"+\" or space only)");
    assert.equal(B.error("Warning 123: x\n"), "");
    assert.equal(B.saveName("qr", new Date(2026, 11, 3, 9, 5, 7)), "qr-20261203-090507.png");
});
