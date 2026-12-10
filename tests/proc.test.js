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
