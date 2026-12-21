const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");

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

test("QML and lib/*.js: no method QML's engine lacks (flatMap, matchAll, trimEnd…)", () => {
    const root = path.join(__dirname, ".."), bad = [];
    const missing = /\.(flatMap|flat|findLast|findLastIndex|toSorted|toReversed|toSpliced|matchAll|replaceAll|trimStart|trimEnd)\(|(?<!\bws)\.at\(|\bObject\.(fromEntries|hasOwn|groupBy)\(|\bstructuredClone\(/;
    const files = fs.readdirSync(root, { recursive: true }).map(String)
        .filter(f => /^lib\/.*\.js$/.test(f) || (f.endsWith(".qml") && !/^(temp|\.superpowers|\.git|node_modules)\//.test(f)));
    assert.ok(files.length > 100, String(files.length));
    for (const f of files)
        fs.readFileSync(path.join(root, f), "utf8").split("\n").forEach((l, i) => {
            const m = missing.exec(l.replace(/(^|\s)\/\/.*$/, ""));
            if (m) bad.push(`${f}:${i + 1} ${m[0]}`);
        });
    assert.deepEqual(bad, []);
});
