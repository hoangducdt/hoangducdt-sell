"use strict";
// The same property or signal handler set twice in one QML object: the engine refuses the whole file
// ("Property value set multiple times") and the shell does not start at all. qmllint says nothing about
// it — CastMenu.qml shipped with two onMenuChanged and a clean install had no shell (5.76 + 4.32.1).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");

// comments and strings/regexes blanked, line breaks kept
function blank(src) {
    return src.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|(?<=[(,=:!&|?]\s*)\/(?![/*])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/[a-z]*/g,
        m => (m[0] === "/" && (m[1] === "/" || m[1] === "*") ? "" : "0") + m.replace(/[^\n]/g, ""));
}

// [{ name, line, first }] — a name bound twice directly in one object ("Type {", "Type on prop {");
// any other brace is JS (a function, a handler's block, an object literal): not looked at
function duplicates(src) {
    const out = [], stack = [];
    blank(src).split("\n").forEach((text, i) => {
        let stmt = "", bound = false;
        const next = () => { stmt = ""; bound = false; };
        for (const ch of text) {
            const cur = stack[stack.length - 1];
            if (ch === "{") {
                stack.push({ seen: /(?:^|[\s:,[])[A-Z][\w.]*(?:\s+on\s+[\w.]+)?\s*$/.test(stmt) ? new Map() : null, depth: 0 });
                next();
                continue;
            }
            if (ch === "}") { stack.pop(); next(); continue; }
            if (ch === ";") { next(); continue; }
            if (cur && "([".includes(ch)) cur.depth++;
            if (cur && ")]".includes(ch)) cur.depth--;
            if (ch === ":" && !bound && cur && cur.seen && cur.depth === 0) {
                const m = /^\s*(?:(?:(?:default|required|readonly|final)\s+)*property\s+[\w.<>]+\s+)?([A-Za-z_][\w.]*)\s*$/.exec(stmt);
                bound = true;
                if (m && cur.seen.has(m[1])) out.push({ name: m[1], line: i + 1, first: cur.seen.get(m[1]) });
                else if (m) cur.seen.set(m[1], i + 1);
            }
            stmt += ch;
        }
    });
    return out;
}

const qmlFiles = fs.readdirSync(root, { recursive: true }).map(String)
    .filter(f => f.endsWith(".qml") && !/^(temp|\.superpowers|\.git|node_modules)\//.test(f));

test("duplicates(): finds a handler, a property and a one-line repeat; not other objects or JS", () => {
    assert.deepEqual(duplicates("Item {\n    onAChanged: if (x) y()\n    width: 1\n    onAChanged: z()\n}"), [{ name: "onAChanged", line: 4, first: 2 }]);
    assert.equal(duplicates("Item { x: 1; x: 2 }").length, 1);
    assert.equal(duplicates("Item {\n    property int a: 1\n    a: 2\n}").length, 1);
    assert.equal(duplicates("Item {\n    x: 1 // x: 2\n    Item { x: 1 }\n    Item { x: 1 }\n}").length, 0);
    assert.equal(duplicates("Item {\n    function f() {\n        const a = { k: 1 };\n        return { k: 2, b: { k: 3 } };\n    }\n    k: 1\n}").length, 0);
});

test("no QML object sets a property or handler twice (the shell would not load)", () => {
    assert.ok(qmlFiles.length > 100, String(qmlFiles.length));
    const bad = qmlFiles.flatMap(f => duplicates(fs.readFileSync(path.join(root, f), "utf8")).map(d => `${f}:${d.line} ${d.name} (first at ${d.first})`));
    assert.deepEqual(bad, []);
});
