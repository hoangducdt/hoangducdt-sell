// A QML type of the shell (a file Name.qml) used in another file must be reachable there: same
// folder, a relative `import "<dir>"` or a `qs.<path>` import. qmllint (as run by scripts/lint.sh)
// does not report an unreachable one; Quickshell refuses to load the whole config ("X is not a
// type"), which only the smoke-tour in CI sees (6.22: Segmented used in quickactions).
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const fs = require("fs");
const { execSync } = require("child_process");

const root = path.join(__dirname, "..");
const files = execSync("git ls-files '*.qml'", { cwd: root, encoding: "utf8" }).trim().split("\n").filter(Boolean);
const dirOf = {};   // type name → folders that define it
for (const f of files) {
    const name = path.basename(f, ".qml");
    if (!/^[A-Z]/.test(name)) continue;
    (dirOf[name] ??= new Set()).add(path.dirname(f));
}
function strip(src) {   // drop comments and string contents, keep line count
    return src.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, " "))
        .replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`/g, m => m.replace(/[^\n]/g, " "))
        .replace(/\/\/[^\n]*/g, "");
}

test("every shell QML type used in a file is imported there", () => {
    const bad = [];
    for (const f of files) {
        if (!f.startsWith("modules/") && !f.startsWith("components/") && !f.startsWith("services/") && f !== "shell.qml") continue;
        const raw = fs.readFileSync(path.join(root, f), "utf8");
        const here = path.dirname(f);
        const reach = new Set([here]);
        for (const m of raw.matchAll(/^import\s+"([^"]+)"\s*$/gm))
            if (!m[1].endsWith(".js")) reach.add(path.normalize(path.join(here, m[1])));
        for (const m of raw.matchAll(/^import\s+qs\.([\w.]+)/gm)) reach.add(m[1].replace(/\./g, "/"));
        const src = strip(raw);
        for (const m of src.matchAll(/(?:^|[\s:;{(,])([A-Z]\w*)\s*\{/g)) {
            const dirs = dirOf[m[1]];
            if (!dirs || [...dirs].some(d => reach.has(d))) continue;
            bad.push(`${f}:${src.slice(0, m.index).split("\n").length}: ${m[1]} (in ${[...dirs].join(", ")})`);
        }
    }
    assert.deepEqual(bad, []);
});
