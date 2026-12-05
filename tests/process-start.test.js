// A Process whose result comes only from StdioCollector.onStreamFinished must always finish: in
// Quickshell 0.3.2 a command that cannot start (not installed) gives only running=false — no
// exited, no streamFinished — so whatever waits for it waits for ever (audit 4 R1#L3, 4.20.1).
// So such a Process either handles onExited/onRunningChanged itself, or its command starts with
// something that always starts: sh/bash, Proc.run(…) (sh -c 'exec "$@"': a missing program
// exits 127, the streams close), Proc.guarded(…) (setpriv), or a script of the shell.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");
const P = require("../lib/proc.js");

const root = path.join(__dirname, "..");
const files = execSync("git ls-files '*.qml'", { cwd: root, encoding: "utf8" }).trim().split("\n").filter(Boolean);

function skipString(s, i) { const q = s[i]; i++; while (i < s.length && s[i] !== q) { if (s[i] === "\\") i++; i++; } return i + 1; }
// the `Process { … }` / `RerunProcess { … }` blocks of a file (strings skipped when matching braces)
function blocks(src) {
    const out = [], re = /\b(Process|RerunProcess)\s*\{/g;
    let m;
    while ((m = re.exec(src))) {
        let i = m.index + m[0].length, d = 1;
        while (i < src.length && d) {
            const c = src[i];
            if (c === '"' || c === "'" || c === "`") { i = skipString(src, i); continue; }
            if (c === "{") d++; else if (c === "}") d--;
            i++;
        }
        out.push({ line: src.slice(0, m.index).split("\n").length, body: src.slice(m.index, i) });
    }
    return out;
}
const SAFE = /^\s*(\[\s*"(sh|bash)"|(Proc|P)\.(run|guarded|haveArgv)\(|\[\s*Quickshell\.shellDir\s*\+\s*"\/scripts\/)/;

test("lib/proc.js run(): a missing program still ends, with 127 and closed streams", () => {
    const argv = P.run(["hoangducdt-no-such-program-4201", "x"]);
    assert.deepEqual(argv.slice(0, 4), ["sh", "-c", 'exec "$@"', "sh"]);
    let code = 0;
    try { execSync(argv.map(a => "'" + a.replace(/'/g, "'\\''") + "'").join(" "), { stdio: "pipe" }); } catch (e) { code = e.status; }
    assert.equal(code, 127);
    assert.equal(execSync(P.run(["printf", "%s|", "a b", "$c"]).map(a => "'" + a.replace(/'/g, "'\\''") + "'").join(" "), { encoding: "utf8" }), "a b|$c|", "arguments passed as they are");
});

test("every Process waiting on onStreamFinished starts something that always starts (4.20.1)", () => {
    const bad = [];
    for (const f of files) {
        const src = fs.readFileSync(path.join(root, f), "utf8");
        for (const b of blocks(src)) {
            if (!/onStreamFinished/.test(b.body) || /\bon(Exited|RunningChanged)\s*:/.test(b.body)) continue;
            // its commands: `command: …` in the block, and `<id>.command = …` / `command = …` in the file
            const cmds = [];
            const own = b.body.match(/\bcommand\s*:\s*([^\n]*)/);
            if (own) cmds.push(own[1]);
            const id = (b.body.match(/\bid\s*:\s*(\w+)/) || [])[1];
            if (id) for (const m of src.matchAll(new RegExp("\\b" + id + "\\.command\\s*=\\s*([^\\n]*)", "g"))) cmds.push(m[1]);
            if (!cmds.length) for (const m of b.body.matchAll(/(?<![.\w])command\s*=\s*([^\n]*)/g)) cmds.push(m[1]);
            if (!cmds.length) { bad.push(f + ":" + b.line + " (no command found)"); continue; }
            for (const c of cmds) if (!SAFE.test(c)) bad.push(f + ":" + b.line + "  " + c.slice(0, 70));
        }
    }
    assert.equal(bad.length, 0, "\n" + bad.join("\n"));
});
