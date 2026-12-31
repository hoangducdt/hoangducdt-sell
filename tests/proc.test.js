const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const P = require("../lib/proc.js");
const root = path.join(__dirname, "..");

test("guarded: the command dies with the shell (setpriv --pdeathsig)", () => {
    assert.deepEqual(P.guarded(["nmcli", "monitor"]), ["setpriv", "--pdeathsig", "TERM", "nmcli", "monitor"]);
});

const LONG = /event-stream|"monitor"|--watch|infinity|"cava"|night-build|while :|bluetoothctl|voice-rec\.py|recorder|"setsid"/;
test("every long-running Process command is guarded", () => {
    const files = [];
    const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith(".qml")) files.push(p); } };
    for (const d of ["services", "modules", "components"]) walk(path.join(root, d));
    const bad = [];
    for (const f of files) {
        fs.readFileSync(f, "utf8").split("\n").forEach((l, i) => {
            if (!/(\bcommand:|\.command =)/.test(l) || !LONG.test(l)) return;
            if (/command -v/.test(l)) return;
            if (!/guarded\(|setpriv/.test(l)) bad.push(path.relative(root, f) + ":" + (i + 1));
        });
    }
    assert.deepEqual(bad, []);
});

test("no session file falls back to a guessable /tmp name (Paths.runtimeDir) (audit R2#12)", () => {
    const bad = [];
    const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith(".qml"))
        fs.readFileSync(p, "utf8").split("\n").forEach((l, i) => { if (/\|\|\s*"\/tmp"|"\/tmp\/|XDG_RUNTIME_DIR:-\/tmp/.test(l) && !/^\s*\/\//.test(l)) bad.push(path.relative(root, p) + ":" + (i + 1)); }); } };
    for (const d of ["services", "modules", "components"]) walk(path.join(root, d));
    assert.deepEqual(bad, []);
});

test("notifyArgv escapes the body (& < >), never the summary", () => {
    const a = P.notifyArgv("A & <b>", "name <br> & co > x");
    assert.equal(a[a.length - 1], "name &lt;br&gt; &amp; co &gt; x");
    assert.equal(a[a.length - 2], "A & <b>", "the summary is shown as plain text");
    assert.equal(P.escBody("a<b&c>"), "a&lt;b&amp;c&gt;");
    const LS = require("../lib/localsend.js");
    const body = LS.askBody({ total: 10, files: [{ name: "x<br>.png" }] }, t => ({ text: t }));
    assert.match(P.notifyArgv("s", body).pop(), /x&lt;br&gt;\.png/, "escaped once, not twice");
});
test("a notify-send argv built outside notifyArgv escapes its body", () => {
    const fs = require("fs"), path = require("path"), root = path.join(__dirname, "..");
    const files = require("child_process").execFileSync("git", ["ls-files", "*.qml", "lib/*.js", "services/*.js"], { cwd: root, encoding: "utf8" }).split("\n").filter(f => f && f !== "lib/proc.js" && f !== "lib/i18n.js");
    const own = /./;
    const ok = { "lib/viewer.js": /notify-send -a "Hoàng Đức Sell" -- "\$3"/, "lib/drives.js": /&amp;/, "config/Config.qml": /Proc\.escBody\(/, "lib/ai.js": /sell-chat-|"\$f"/, "services/Events.qml": /Proc\.escBody\(/,
        "services/NextSteps.qml": own, "services/Welcome.qml": own, "services/Screenshot.qml": own };
    const bad = [];
    for (const f of files) {
        const src = fs.readFileSync(path.join(root, f), "utf8");
        if (!/\["notify-send"|notify-send -/.test(src)) continue;
        if (!ok[f] || !ok[f].test(src)) bad.push(f);
    }
    assert.deepEqual(bad, []);
});

test("a watcher that keeps ending is started again ever more slowly (audit 12 R5#5)", () => {
    const fs = require("node:fs"), path = require("node:path");
    for (const f of ["Crashes", "Gamepads"]) {
        const src = fs.readFileSync(path.join(__dirname, "../services", f + ".qml"), "utf8");
        assert.match(src, /restartPlan\(\{ fails, since \}/, f);
        assert.doesNotMatch(src, /id: retry; interval:/, f);
    }
});


test("helperArgv: built first, run with its arguments; the reason is kept when it cannot be built, an older one still runs", () => {
    const os = require("node:os"), { spawnSync } = require("node:child_process");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell helper-"));
    try {
        const build = path.join(d, "build.sh"), bin = path.join(d, "bin");
        const run = () => { const a = P.helperArgv(build, bin, ["talk", "a b"]); return spawnSync(a[0], a.slice(1), { encoding: "utf8" }); };
        fs.writeFileSync(build, "echo missing go; exit 4");
        assert.deepEqual([run().status, run().stderr], [4, "missing go\n"]);
        fs.writeFileSync(bin, '#!/bin/sh\nprintf "%s|" "$@"', { mode: 0o755 });
        assert.equal(run().stdout, "talk|a b|");
        fs.writeFileSync(build, "echo ok");
        assert.deepEqual([run().stdout, run().stderr], ["talk|a b|", ""]);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
    assert.equal(P.binDir("relative", "/h"), "/h/.local/bin");
    assert.equal(P.binDir("/opt/b", "/h"), "/opt/b");
});
