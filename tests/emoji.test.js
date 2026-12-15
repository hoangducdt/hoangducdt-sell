"use strict";
// Emoji picker data (assets/data/emoji.json): every fully-qualified emoji of Unicode's emoji-test.txt
// (scripts/gen-emoji.js) — single code points only (Python's unicodedata) left out flags, skin tones,
// keycaps and ZWJ sequences (families, professions, 🏳️‍🌈…): 1734 of ~3900.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const G = require("../scripts/gen-emoji.js");
const E = require("../lib/emoji.js");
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
  assert.deepEqual(G.parse(txt), [["😀", "grinning face", 0], ["☺️", "smiling face", 0], ["🇻🇳", "flag: vietnam", 8]]);
});

test("emoji.json: the whole set — flags, skin tones, keycaps, ZWJ sequences", () => {
  assert.ok(list.length > 3700, String(list.length));
  const has = ch => list.some(e => e[0] === ch);
  for (const ch of ["😀", "🇻🇳", "👍🏽", "1️⃣", "👨‍👩‍👧‍👦", "🏳️‍🌈", "🧑‍💻", "🫪"]) assert.ok(has(ch), ch);
  assert.ok(list.every(e => Array.isArray(e) && e.length === 3 && e[2] >= 0 && e[2] < E.GROUPS.length && typeof e[0] === "string" && typeof e[1] === "string" && e[1] === e[1].toLowerCase()));
  assert.equal(new Set(list.map(e => e[0])).size, list.length);
});

// the picker listed the first 60 emoji as text rows, no groups: 3884 reachable only by typing their name
test("catalogue: every group lists its own emoji, all of them, skin tones left to the search", () => {
  let n = 0;
  for (const g of E.GROUPS.filter(x => x.unicode)) { const r = E.pick(list, "", g.id, []); assert.ok(r.length > 80, g.id + " " + r.length); n += r.length; }
  assert.equal(n, list.filter(e => !/skin tone/.test(e[1])).length);
  const has = (g, ch) => E.pick(list, "", g, []).some(e => e[0] === ch);
  assert.ok(has("flags", "🇻🇳") && has("food", "🍜") && has("smileys", "😀") && has("people", "👍") && !has("people", "👍🏽"));
  assert.ok(E.pick(list, "thumbs medium", "flags", []).some(e => e[0] === "👍🏽"), "a search looks in every group, words in any place");
});
test("recent emoji: a tab once there are any, last used first, no repeat, capped; a broken file = none", () => {
  assert.equal(E.tabs([])[0].id, "smileys"); assert.equal(E.tabs(["😀"])[0].id, "recent");
  assert.deepEqual(E.addRecent(["a", "b"], "b"), ["b", "a"]);
  assert.equal(E.addRecent(Array.from({ length: 60 }, (_, i) => "x" + i), "y").length, E.MAX_RECENT);
  assert.deepEqual(E.pick(list, "", "recent", ["🇻🇳", "😀", "?"]).map(e => e[0]), ["🇻🇳", "😀"]);
  assert.deepEqual([E.parseRecent("{"), E.parseRecent('["😀",1]')], [[], ["😀"]]);
});
test("launcher: emoji follow the person's list / grid choice (launcher.grid), with the switch there too", () => {
  const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8"), l = read("modules/launcher/Launcher.qml"), g = read("modules/launcher/EmojiGrid.qml");
  assert.match(l, /readonly property bool emojiGrid: emojiMode && gridMode/);
  assert.match(l, /EmojiGrid \{[\s\S]*?visible: win\.emojiMode\n[\s\S]*?onGridToggled: \{ Config\.set\("launcher\.grid", !win\.gridMode\)/);
  assert.match(g, /visible: root\.gridMode && count > 0/);
  assert.ok(l.indexOf("EmojiGrid {") < l.indexOf("ListView {"), "the groups above the list");
  assert.equal(require("../lib/defaults.js").DEFAULTS.launcher.grid, false, "a list until the person picks the grid");
});

// audit 8 R5#F6: emoji.json was read at every start (the launcher is built then), and a search gave
// every match ("a": ~3200 rows)
test("emoji: read only once the picker asks; a search gives at most SEARCH_MAX", () => {
    const fs = require("node:fs"), path = require("node:path"), E = require("../lib/emoji.js");
    const list = JSON.parse(fs.readFileSync(path.join(__dirname, "../assets/data/emoji.json"), "utf8"));
    const a = E.pick(list, "a", "", []);
    assert.equal(a.length, E.SEARCH_MAX);
    assert.deepEqual(E.pick(list, "grinning face", "", []).map(e => e[0]).slice(0, 1), ["😀"]);
    assert.match(fs.readFileSync(path.join(__dirname, "../services/Emoji.qml"), "utf8"), /path: root\.requested \? Quickshell\.shellDir \+ "\/assets\/data\/emoji\.json" : ""/);
});

// audit 9 R4-12: a search stops at SEARCH_MAX matches with no word of it — the one looked for may be
// past the end. The launcher says so.
test("emoji search: a list cut at SEARCH_MAX says so", () => {
    const s = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/launcher/Launcher.qml"), "utf8");
    assert.match(s, /visible: win\.emojiMode && win\.term !== "" && win\.results\.length >= Em\.SEARCH_MAX/);
    assert.match(s, /I18n\.tr\("Chỉ hiện %1 kết quả đầu — gõ thêm để thu hẹp"\)\.arg\(Em\.SEARCH_MAX\)/);
});
