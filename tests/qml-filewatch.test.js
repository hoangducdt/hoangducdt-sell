// audit 11 R1#1: a FileView with watchChanges but no onFileChanged handler keeps the old text — a write
// built from it (OneDrive's setOption) dropped what was changed outside the shell. Each watched FileView
// reloads on fileChanged.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("every FileView with watchChanges reloads on fileChanged", () => {
    const root = path.join(__dirname, ".."), bad = [];
    const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name);
        if (e.isDirectory()) { if (!/node_modules|^\.|^temp$/.test(e.name)) walk(p); continue; }
        if (!p.endsWith(".qml")) continue;
        const s = fs.readFileSync(p, "utf8"), re = /\bFileView\s*\{/g;
        let m;
        while ((m = re.exec(s))) {
            let i = m.index + m[0].length, depth = 1;
            while (depth && i < s.length) { if (s[i] === "{") depth++; else if (s[i] === "}") depth--; i++; }
            const body = s.slice(m.index, i);
            if (/watchChanges:\s*true/.test(body) && !/onFileChanged\s*:/.test(body))
                bad.push(path.relative(root, p) + ":" + s.slice(0, m.index).split("\n").length);
        }
    } };
    walk(root);
    assert.deepEqual(bad, []);
});
