#!/usr/bin/env node
"use strict";
const fs = require("fs");
const path = require("path");
const [versionsFile, metaFile] = process.argv.slice(2);
if (!versionsFile || !metaFile) { console.error("usage: gen-material-icons.js <versions.json> <metadata.json>"); process.exit(2); }

const names = new Set(Object.keys(JSON.parse(fs.readFileSync(versionsFile, "utf8"))));
const meta = JSON.parse(fs.readFileSync(metaFile, "utf8"));
const suffixes = Object.keys(meta.suffixes || {}).filter(Boolean).sort((a, b) => b.length - a.length);
const KEYS = { "Actions": "actions", "Activities": "activities", "Android": "android", "Audio & Video": "media",
    "Business": "business", "Communicate": "communicate", "Hardware": "hardware", "Home": "home", "Household": "household",
    "Images": "images", "Maps": "maps", "Privacy": "privacy", "Social": "social", "Text": "text", "Transit": "transit",
    "Travel": "travel", "UI Actions": "ui" };

function base(k) {
    for (const s of suffixes) if (k.endsWith("-" + s)) return k.slice(0, -s.length - 1);
    return k;
}
const cats = {}, placed = new Set();
for (const [label, list] of Object.entries(meta.categories || {})) {
    const key = KEYS[label];
    if (!key) throw new Error("unknown category: " + label);
    const set = new Set();
    for (const k of list) { const n = base(k).replace(/-/g, "_"); if (names.has(n)) { set.add(n); placed.add(n); } }
    cats[key] = [...set].sort();
}
cats.other = [...names].filter(n => !placed.has(n)).sort();

const out = [
    "const CATS = " + JSON.stringify(Object.keys(cats)) + ";",
    "const ICONS = {",
    ...Object.entries(cats).map(([k, v]) => "    " + k + ": " + JSON.stringify(v.join(" ")) + ","),
    "};",
    'if (typeof module !== "undefined") module.exports = { CATS, ICONS };',
    "",
];
fs.writeFileSync(path.join(__dirname, "../lib/materialicons.js"), out.join("\n"));
console.log(names.size + " icons, " + Object.keys(cats).length + " categories");
