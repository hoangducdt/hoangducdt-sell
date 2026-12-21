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

const Q = require("./lib/qmlblocks.js");
// the `Process { … }` / `RerunProcess { … }` blocks of a file
const blocks = src => Q.blocks(src, "Process|RerunProcess");
// (also lib/onedrivesell.js's commands made of sh: checked below)
const SHELL_CMDS = ["dirCheckCommand", "backupCountCommand", "sockProbeCommand"];
const SAFE = new RegExp('^\\s*(\\[\\s*"(sh|bash)"|(Proc|P)\\.(run|guarded|haveArgv)\\(|\\[\\s*Quickshell\\.shellDir\\s*\\+\\s*"\\/scripts\\/|' +
                        "S\\.(" + SHELL_CMDS.join("|") + ")\\()");

test("lib/onedrivesell.js: the commands taken as safe start with sh", () => {
    const S = require("../lib/onedrivesell.js");
    for (const f of SHELL_CMDS) assert.equal(S[f]("/x")[0], "sh", f);
});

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

// audit 10 R1#3: a block that waits on onExited alone is fine for a program the shell requires, but a
// program of an OPTIONAL package (packages/optional.txt) may not be installed: then Quickshell gives only
// running=false and the feature stays silent (Quick actions → QR code without zint). Such a command goes
// through Proc.run (127 → a hint to install) / guarded / haveArgv — whether written in the block or
// built by a lib/*.js function (B.argv → ["zint", …]).
const OPTIONAL_PROGS = { "wf-recorder": "wf-recorder", "gpu-screen-recorder": "gpu-screen-recorder", swappy: "swappy", zint: "zint",
    zbar: "zbarimg", tesseract: "tesseract", "whisper-cpp": "whisper-cli", plocate: "locate", fd: "fd", fprintd: "fprintd-list" };
test("a Process of an optional program goes through Proc.run / guarded / haveArgv (audit 10 R1#3)", () => {
    const opt = fs.readFileSync(path.join(root, "packages/optional.txt"), "utf8").split("\n").map(l => l.replace(/#.*/, "").trim()).filter(Boolean);
    const progs = opt.map(p => OPTIONAL_PROGS[p]).filter(Boolean);
    assert.ok(progs.includes("zint") && progs.length >= 8, "optional programs known: " + progs.join(" "));
    const lead = new RegExp(`\\[\\s*"(${progs.join("|")})"`);
    const libs = {};
    const libOf = (src, alias) => {
        const m = new RegExp(`import\\s+"([^"]+\\.js)"\\s+as\\s+${alias}\\b`).exec(src);
        if (!m) return "";
        const p = path.join(root, "lib", path.basename(m[1]));
        if (!(p in libs)) libs[p] = fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
        return libs[p];
    };
    const bad = [];
    for (const f of files) {
        const src = fs.readFileSync(path.join(root, f), "utf8");
        for (const b of blocks(src)) {
            const cmds = [];
            const own = b.body.match(/\bcommand\s*:\s*([^\n]*)/);
            if (own) cmds.push(own[1]);
            const id = (b.body.match(/\bid\s*:\s*(\w+)/) || [])[1];
            if (id) for (const m of src.matchAll(new RegExp("\\b" + id + "\\.command\\s*=\\s*([^\\n]*)", "g"))) cmds.push(m[1]);
            for (const c of cmds) {
                if (SAFE.test(c)) continue;
                const call = /^\s*(\w+)\.\w+\(/.exec(c);
                if (lead.test(c) || (call && lead.test(libOf(src, call[1])))) bad.push(f + ":" + b.line + "  " + c.slice(0, 70));
            }
        }
    }
    assert.equal(bad.length, 0, "\n" + bad.join("\n"));
});

// audit 10 R1#5: a watcher that runs as long as the shell (journalctl -f, udevadm monitor, od of a device…)
// outlives it when the shell crashes unless setpriv --pdeathsig ends it (lib/proc.js guarded): each crash
// and restart left one more orphan. The command (in the block, or a lib/*.js constant it names) is
// checked; a watcher starts with Proc.guarded / ["setpriv".
const WATCH = /\b(udevadm|gdbus|dbus|busctl)"?,?\s*"?monitor\b|event-stream|\bsubscribe\b|\b(journalctl|tail)\b[^;|&]*\s(-f|--follow)\b|--watch\b|\s-lms\b|\bstdbuf\b|\bod\s+-An\b|inotifywait\s+-m|"monitor-sensor"\s*,/;
test("every long-running watcher is guarded (audit 10 R1#5)", () => {
    const bad = [];
    for (const f of files) {
        const src = fs.readFileSync(path.join(root, f), "utf8");
        for (const b of blocks(src)) {
            const cmds = [];
            const own = b.body.match(/\bcommand\s*:\s*([^\n]*)/);
            if (own) cmds.push(own[1]);
            const id = (b.body.match(/\bid\s*:\s*(\w+)/) || [])[1];
            if (id) for (const m of src.matchAll(new RegExp("\\b" + id + "\\.command\\s*=\\s*([^\\n]*)", "g"))) cmds.push(m[1]);
            for (const c of cmds) {
                // the text it runs: the line, plus any lib constant / function it names (F.WATCH_SH)
                let text = c;
                for (const m of c.matchAll(/\b([A-Z]\w*)\.([A-Za-z_]\w*)\b/g)) {
                    const imp = new RegExp(`import\\s+"([^"]+\\.js)"\\s+as\\s+${m[1]}\\b`).exec(src);
                    if (!imp) continue;
                    const lib = fs.readFileSync(path.join(root, "lib", path.basename(imp[1])), "utf8");
                    const def = new RegExp(`(?:const|function)\\s+${m[2]}\\b[^\\n]*`).exec(lib);
                    if (def) text += " " + def[0];
                }
                if (WATCH.test(text) && !/^\s*((Proc|P)\.(guarded|haveArgv)\(|\[\s*"setpriv")/.test(c)) bad.push(f + ":" + b.line + "  " + c.slice(0, 80));
            }
        }
    }
    assert.equal(bad.length, 0, "\n" + bad.join("\n"));
});

// A lib alias used without its import is a ReferenceError only when that line runs — lint and the
// smoke tour don't see it. Quick actions → QR code called Proc.run without importing lib/proc.js:
// render() threw, zint never ran, nothing showed.
test("a QML file that calls Proc.* / P.* imports lib/proc.js under that name", () => {
    const bad = [];
    for (const f of files) {
        const src = fs.readFileSync(path.join(root, f), "utf8");
        for (const alias of ["Proc", "P"]) {
            const use = src.match(new RegExp("(?<![\\w.$])" + alias + "\\.(run|guarded|haveArgv|atomicWriteArgv|present|ask|ended|restartPlan|notifyArgv|FOCUSED_OUTPUT_SH|APP)\\b"));
            if (!use) continue;
            if (!new RegExp('^import\\s+"[^"]*lib/proc\\.js"\\s+as\\s+' + alias + "\\s*$", "m").test(src)) bad.push(f + "  " + use[0]);
        }
    }
    assert.equal(bad.length, 0, "\n" + bad.join("\n"));
});
