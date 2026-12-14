#!/usr/bin/env node
// Emoji picker data: assets/data/emoji.json = [[emoji, name, group], …] for every fully-qualified emoji of
// Unicode's emoji-test.txt, in its order (groups: smileys, people, … flags) — flags, skin tones, keycaps
// and ZWJ sequences included. Names lower-case (the picker matches the lower-cased query).
//   node scripts/gen-emoji.js <emoji-test.txt>
//   (https://unicode.org/Public/<version>/emoji/emoji-test.txt — match the emoji font: Noto Color Emoji
//    2026-09 draws Emoji 17.0; or the unicode-emoji package: /usr/share/unicode/emoji/emoji-test.txt)
"use strict";
const fs = require("node:fs"), path = require("node:path");
const { GROUPS } = require("../lib/emoji.js");

// "1F600 ; fully-qualified # 😀 E1.0 grinning face" under "# group: Smileys & Emotion" → ["😀", "grinning face", 0] (lib/emoji.js GROUPS)
function parse(text) {
    const out = [], seen = new Set();
    let group = -1;
    for (const line of String(text).split("\n")) {
        const g = /^# group: (.+?)\s*$/.exec(line);
        if (g) { group = GROUPS.findIndex(x => x.unicode === g[1]); continue; }
        const m = /^[0-9A-F ]+;\s*fully-qualified\s*#\s*(\S+)\s+E\d+\.\d+\s+(.+?)\s*$/.exec(line);
        if (!m || seen.has(m[1])) continue;
        if (group < 0) throw new Error("gen-emoji: nhóm lạ trước " + m[1] + " — thêm vào lib/emoji.js GROUPS");
        seen.add(m[1]);
        out.push([m[1], m[2].toLowerCase(), group]);
    }
    return out;
}

if (require.main === module) {
    const src = process.argv[2];
    if (!src) { console.error("dùng: node scripts/gen-emoji.js <emoji-test.txt>"); process.exit(2); }
    const list = parse(fs.readFileSync(src, "utf8"));
    if (list.length < 3000) { console.error("gen-emoji: chỉ có " + list.length + " emoji — tệp nguồn đúng chưa?"); process.exit(1); }
    const dst = path.join(__dirname, "../assets/data/emoji.json");
    fs.writeFileSync(dst, "[\n" + list.map(e => JSON.stringify(e)).join(",\n") + "\n]\n");
    console.log("gen-emoji: " + list.length + " emoji → assets/data/emoji.json");
}

module.exports = { parse };
