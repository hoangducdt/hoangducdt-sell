"use strict";
// Emoji picker data (assets/data/emoji.json): every fully-qualified emoji of Unicode's emoji-test.txt
// (scripts/gen-emoji.js) — single code points only (Python's unicodedata) left out flags, skin tones,
// keycaps and ZWJ sequences (families, professions, 🏳️‍🌈…): 1734 of ~3900.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const G = require("../scripts/gen-emoji.js");
const list = JSON.parse(fs.readFileSync(path.join(__dirname, "../assets/data/emoji.json"), "utf8"));

test("parse: fully-qualified only, names kept, groups as order", () => {
  const txt = [
    "# group: Smileys & Emotion", "# subgroup: face-smiling",
    "1F600                                                  ; fully-qualified     # 😀 E1.0 grinning face",
    "263A FE0F                                              ; fully-qualified     # ☺️ E0.6 smiling face",
    "263A                                                   ; unqualified         # ☺ E0.6 smiling face",
    "# group: Component", "1F3FB                                                  ; component           # 🏻 E1.0 light skin tone",
    "# group: Flags", "1F1FB 1F1F3                                            ; fully-qualified     # 🇻🇳 E2.0 flag: Vietnam",
  ].join("\n");
  assert.deepEqual(G.parse(txt), [["😀", "grinning face"], ["☺️", "smiling face"], ["🇻🇳", "flag: vietnam"]]);
});

test("emoji.json: the whole set — flags, skin tones, keycaps, ZWJ sequences", () => {
  assert.ok(list.length > 3700, String(list.length));
  const has = ch => list.some(e => e[0] === ch);
  for (const ch of ["😀", "🇻🇳", "👍🏽", "1️⃣", "👨‍👩‍👧‍👦", "🏳️‍🌈", "🧑‍💻", "🫪"]) assert.ok(has(ch), ch);
  assert.ok(list.every(e => Array.isArray(e) && e.length === 2 && typeof e[0] === "string" && typeof e[1] === "string" && e[1] === e[1].toLowerCase()));
  assert.equal(new Set(list.map(e => e[0])).size, list.length);
});
