// audit 6 R1#L2: every stderr line of gen-fetch-logos.py went to console.warn, a good run included.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("ThemeExport: fetch-logos stderr is warned only when the script failed", () => {
    const s = fs.readFileSync(path.join(__dirname, "../services/ThemeExport.qml"), "utf8");
    const warns = s.split("\n").filter(l => /console\.warn\("\[sell\] fetch logos/.test(l));
    assert.equal(warns.length, 1);
    assert.match(warns[0], /code !== 0/);
});
