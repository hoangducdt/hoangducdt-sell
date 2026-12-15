// AGENTS.md: the project's rules for every agent (Claude Code, Codex, Antigravity) in one file — the same in
// hoangducdt-sell and hoangducdt-dot. Claude Code reads it through CLAUDE.md (`@AGENTS.md`); Codex and
// Antigravity read AGENTS.md itself. Antigravity cuts a rule file past 24 000 bytes, Codex past 32 KiB.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const ROOT = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(ROOT, f), "utf8");
// the part both repos share: "Ngôn ngữ" up to the project's own part
const shared = s => s.slice(s.indexOf("## Ngôn ngữ"), s.indexOf("## Riêng dự án: bắt đầu phiên"));

test("AGENTS.md holds the rules, small enough for every tool to read whole", () => {
    const a = read("AGENTS.md");
    assert.ok(Buffer.byteLength(a) < 24000, "AGENTS.md is " + Buffer.byteLength(a) + " bytes (Antigravity reads 24 000)");
    for (const h of ["## Ngôn ngữ", "## Công cụ (Claude Code · Codex · Antigravity)", "## Quy tắc chung", "## Riêng dự án: bắt đầu phiên"])
        assert.ok(a.includes(h), h);
    assert.match(a, /node scripts\/git-guard\.js session/, "how a tool without Claude Code's hooks sets git-guard up");
    assert.ok(!fs.existsSync(path.join(ROOT, "GEMINI.md")), "one rule file: Antigravity reads AGENTS.md and GEMINI.md both");
});

test("CLAUDE.md only brings AGENTS.md in, plus what is Claude Code's own", () => {
    const c = read("CLAUDE.md");
    assert.match(c, /^@AGENTS\.md$/m);
    assert.ok(Buffer.byteLength(c) < 3000, "CLAUDE.md keeps no copy of the rules");
    assert.ok(!c.includes("## Quy tắc chung"), "the rules live in AGENTS.md");
});

test("the shared part of AGENTS.md is the same in both repos", t => {
    const other = path.join(ROOT, "..", path.basename(ROOT) === "hoangducdt-sell" ? "hoangducdt-dot" : "hoangducdt-sell", "AGENTS.md");
    if (!fs.existsSync(other)) { t.skip("the other repo is not beside this one"); return; }
    const mine = shared(read("AGENTS.md")), theirs = shared(fs.readFileSync(other, "utf8"));
    assert.ok(mine.length > 1000);
    assert.equal(mine, theirs);
});
