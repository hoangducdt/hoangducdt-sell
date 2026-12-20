const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const P = require("../lib/proc.js");
const root = path.join(__dirname, "..");

test("guarded: the command dies with the shell (setpriv --pdeathsig)", () => {
    assert.deepEqual(P.guarded(["nmcli", "monitor"]), ["setpriv", "--pdeathsig", "TERM", "nmcli", "monitor"]);
});

// A process that runs for as long as the shell (a watcher, a daemon, a loop) must die with it:
// a reload, a crash or `qs kill` otherwise leaves it running — they piled up (66 nmcli monitor, 39
// wl-paste, a sleep lock held by a dead shell's systemd-inhibit). Audit R5#1, #2.
const LONG = /event-stream|"monitor"|--watch|infinity|"cava"|wlsunset|while :|bluetoothctl|voice-rec\.py|recorder|"setsid"/;
test("every long-running Process command is guarded", () => {
    const files = [];
    const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith(".qml")) files.push(p); } };
    for (const d of ["services", "modules", "components"]) walk(path.join(root, d));
    const bad = [];
    for (const f of files) {
        fs.readFileSync(f, "utf8").split("\n").forEach((l, i) => {
            if (!/(\bcommand:|\.command =)/.test(l) || !LONG.test(l)) return;
            if (/command -v/.test(l)) return;                       // only checks a program exists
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

// audit 11 R2#5b: a notification's body is rich text (the card shows it as StyledText) — a Bluetooth device
// named "<b>x" or an SSID with "&" in it changed how the body read. notifyArgv escapes the body once, for
// every caller; the argv built by hand elsewhere escape theirs.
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
    // (lib/ai.js exportArgv: its body is the saved file's path, a name the shell made — sell-chat-<id>.md)
    // (NextSteps, Welcome, Screenshot: the shell's own words only, nothing from outside in the body)
    const own = /./;
    const ok = { "lib/drives.js": /&amp;/, "config/Config.qml": /Proc\.escBody\(/, "lib/ai.js": /sell-chat-|"\$f"/, "services/Events.qml": /Proc\.escBody\(/,
        "services/NextSteps.qml": own, "services/Welcome.qml": own, "services/Screenshot.qml": own };
    const bad = [];
    for (const f of files) {
        const src = fs.readFileSync(path.join(root, f), "utf8");
        if (!/\["notify-send"|notify-send -/.test(src)) continue;
        if (!ok[f] || !ok[f].test(src)) bad.push(f);
    }
    assert.deepEqual(bad, []);
});
