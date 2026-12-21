#!/usr/bin/env node
"use strict";
const fs = require("node:fs"), path = require("node:path");
const { GROUPS } = require("../lib/emoji.js");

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
