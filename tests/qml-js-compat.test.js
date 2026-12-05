const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");

// lib/*.js runs in QML's JS engine too, which has no regex "s" (dotAll) flag: the whole script
// then fails to load ("Invalid regular expression flag 's'") and the shell with it — node runs it
// fine, so the unit tests can't tell. Use [\s\S] instead.
test("lib/*.js: no regex literal with the s flag (QML's engine rejects it)", () => {
    const dir = path.join(__dirname, "..", "lib"), bad = [];
    const flagS = /\/[dgimuy]*s[dgimuy]*(?=\.(?:exec|test)\()|\/[dgimuy]*s[dgimuy]*(?=\s*[,)])(?<=\.(?:replace|match|matchAll|split|search)\(\/.*)/;
    for (const f of fs.readdirSync(dir).filter(f => f.endsWith(".js")))
        fs.readFileSync(path.join(dir, f), "utf8").split("\n").forEach((l, i) => {
            const code = l.replace(/^\s*\/\/.*$/, "");
            if (flagS.test(code)) bad.push(`${f}:${i + 1}`);
        });
    assert.deepEqual(bad, []);
});
