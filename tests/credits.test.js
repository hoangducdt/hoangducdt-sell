const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const { execFileSync } = require("node:child_process");
const ROOT = path.join(__dirname, "..");

const NAMES = ["caelestia", "serpantinum", "ilyamiro", "ArchEclipse", "AymanLyesri", "onedriver", "abraunegg", "jstaf", "notepad-plus-plus", "Notepad++", "HO-COOH", "FastCopy", "shirouzu", "Ultracopier", "alphaonex86", "tarka", "Svetlitski", "FileHop", "PierrunoYT"];
const ALLOWED = new Set(["CREDITS.md", "tests/credits.test.js"]);

function trackedFiles() {
    return execFileSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8" }).split("\0").filter(Boolean);
}

function hits(text, names) {
    const out = [];
    const re = new RegExp(names.map(n => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "gi");
    text.split("\n").forEach((line, i) => {
        for (const m of line.matchAll(re)) out.push({ line: i + 1, name: m[0] });
    });
    return out;
}

test("hits finds a name in any case, with its line", () => {
    assert.deepEqual(hits("a\nlike Caelestia-shell\nb", NAMES), [{ line: 2, name: "Caelestia" }]);
    assert.deepEqual(hits("archeclipse and SERPANTINUM", NAMES).map(h => h.name), ["archeclipse", "SERPANTINUM"]);
    assert.deepEqual(hits("original work", NAMES), []);
});

test("every project credited for ideas is in the list", () => {
    const credits = fs.readFileSync(path.join(ROOT, "CREDITS.md"), "utf8");
    const ideas = credits.split("Ideas that inspired parts of it:")[1];
    assert.ok(ideas, "CREDITS.md keeps its \"Ideas that inspired parts of it:\" section");
    const links = [...ideas.matchAll(/\[([^\]]+)\]\(https:\/\/github\.com\/([^/)]+)\/([^/)]+)\)/g)];
    assert.ok(links.length > 0, "the section links the projects");
    for (const [, text, owner] of links)
        for (const n of [text, owner])
            assert.ok(hits(n, NAMES).length > 0, `CREDITS.md credits "${n}": add it to NAMES in tests/credits.test.js`);
});

test("projects that inspired the shell are named only in CREDITS.md", () => {
    const found = [];
    for (const f of trackedFiles()) {
        if (ALLOWED.has(f)) continue;
        const p = path.join(ROOT, f);
        let buf;
        try { buf = fs.readFileSync(p); } catch { continue; }
        if (buf.includes(0)) continue;
        for (const h of hits(buf.toString("utf8"), NAMES)) found.push(`${f}:${h.line}: ${h.name}`);
    }
    assert.deepEqual(found, [], "named outside CREDITS.md (AGENTS.md: the project writes only about itself)");
});
