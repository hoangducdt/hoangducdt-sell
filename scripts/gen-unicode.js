#!/usr/bin/env node
"use strict";
const fs = require("node:fs"), path = require("node:path");
const { GROUPS, RANGES } = require("../lib/emoji.js");

function groupOf(cp) {
    for (const id of Object.keys(RANGES))
        if (RANGES[id].some(r => cp >= r[0] && cp <= r[1])) return GROUPS.findIndex(g => g.id === id);
    return -1;
}
function parse(text) {
    const out = [];
    for (const line of String(text).split("\n")) {
        const f = line.split(";");
        if (f.length < 3 || !/^[0-9A-F]{4,6}$/.test(f[0]) || f[1].charAt(0) === "<" || /^C/.test(f[2])) continue;
        const cp = parseInt(f[0], 16), g = groupOf(cp);
        if (g >= 0) out.push([String.fromCodePoint(cp), f[1].toLowerCase(), g]);
    }
    return out;
}

if (require.main === module) {
    const src = process.argv[2];
    if (!src) { console.error("dùng: node scripts/gen-unicode.js <UnicodeData.txt>"); process.exit(2); }
    const list = parse(fs.readFileSync(src, "utf8"));
    if (list.length < 1000) { console.error("gen-unicode: chỉ có " + list.length + " ký tự — tệp nguồn đúng chưa?"); process.exit(1); }
    const dst = path.join(__dirname, "../assets/data/unicode.json");
    fs.writeFileSync(dst, "[\n" + list.map(e => JSON.stringify(e)).join(",\n") + "\n]\n");
    console.log("gen-unicode: " + list.length + " ký tự → assets/data/unicode.json");
}

module.exports = { parse };
