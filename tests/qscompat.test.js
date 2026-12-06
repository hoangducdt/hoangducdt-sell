// 5.51: the shell runs on Quickshell 0.3.2 and on quickshell-git. Where the two differ, the code is
// version-gated with Quickshell's own preprocessor (`//@ if hasVersion(major, minor[, ["feature"]])`
// … `//@ endif`, read before QML parses the file; its scanner knows only `if` and `endif` — the other
// side of a gate is a second `//@ if !hasVersion(…)`) — no C++ plugin, no second copy of a file. Each
// gate must be well formed: an unclosed one is an error on every build.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const root = path.join(__dirname, "..");

function qmlFiles(dir) {
    const out = [];
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.name.startsWith(".") || e.name === "node_modules" || e.name === "temp") continue;
        const p = path.join(dir, e.name);
        if (e.isDirectory()) out.push(...qmlFiles(p));
        else if (e.name.endsWith(".qml")) out.push(p);
    }
    return out;
}

// the gates of one file: problems as strings (empty = fine)
function gateProblems(src) {
    const bad = [];
    let depth = 0;
    src.split("\n").forEach((l, i) => {
        const m = l.trim().match(/^\/\/@\s*(if|elif|else|endif)\b\s*(.*)$/);
        if (!m) return;
        const [, kw, cond] = m;
        if (kw === "if") {
            // only version checks: anything else would depend on the machine, not the build
            if (!/^(!\s*)?has(Qt)?Version\(\s*\d+\s*,\s*\d+\s*(,\s*\[[^\]]*\]\s*)?\)$/.test(cond.trim())) bad.push(`${i + 1}: if ${cond.trim()}`);
            depth++;
        } else if (kw === "endif") {
            if (!depth) bad.push(`${i + 1}: endif without an if`);
            else depth--;
        } else bad.push(`${i + 1}: //@ ${kw} — not known to Quickshell (use a second //@ if !hasVersion(…))`);
    });
    if (depth) bad.push(`${depth} if without endif`);
    return bad;
}

test("gate checker: well formed gates pass; unclosed, stray or non-version ones are named", () => {
    assert.deepEqual(gateProblems("a\n//@ if hasVersion(0, 4)\nb\n//@ endif\n//@ if !hasVersion(0, 4)\nc\n//@ endif\n"), []);
    assert.deepEqual(gateProblems("//@ if hasVersion(0, 4, [\"feat\"])\n//@ endif"), []);
    assert.deepEqual(gateProblems("//@ if hasQtVersion(6, 10)\n//@ endif"), []);
    assert.equal(gateProblems("//@ if hasVersion(0, 4)\nb\n").length, 1);
    assert.equal(gateProblems("//@ endif\n").length, 1);
    assert.equal(gateProblems("//@ if env(\"HOME\")\n//@ endif").length, 1);
    assert.equal(gateProblems("//@ if hasVersion(0, 4)\n//@ else\n//@ endif").length, 1, "no else in Quickshell's preprocessor");
    assert.deepEqual(gateProblems("//@ pragma UseQApplication\n"), [], "pragmas are not gates");
});

test("every QML file: its Quickshell version gates are well formed", () => {
    const bad = [];
    for (const f of qmlFiles(root)) {
        for (const p of gateProblems(fs.readFileSync(f, "utf8"))) bad.push(path.relative(root, f) + ":" + p);
    }
    assert.deepEqual(bad, []);
});
