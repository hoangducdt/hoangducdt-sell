const test = require("node:test");
const assert = require("node:assert/strict");
const F = require("../lib/fonts.js");

test("parseGtkFont splits family and size", () => {
  assert.deepEqual(F.parseGtkFont("'Adwaita Sans 11'"), { family: "Adwaita Sans", size: 11 });
  assert.deepEqual(F.parseGtkFont("'JetBrainsMono Nerd Font 10.5'"), { family: "JetBrainsMono Nerd Font", size: 10.5 });
  assert.deepEqual(F.parseGtkFont("Cantarell"), { family: "Cantarell", size: 0 });
});

test("parseGtkFont strips style words", () => {
  assert.deepEqual(F.parseGtkFont("'Noto Sans Bold Italic 12'"), { family: "Noto Sans", size: 12 });
});

test("parseGtkFont rejects garbage", () => {
  assert.equal(F.parseGtkFont(""), null);
  assert.equal(F.parseGtkFont("No such key"), null);
  assert.equal(F.parseGtkFont(null), null);
});
