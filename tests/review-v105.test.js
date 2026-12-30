const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

test("PerfProcs knows the shell's pid without starting a shell for it (AGY-03)", () => {
    const qml = read("modules/dashboard/PerfProcs.qml");
    assert.doesNotMatch(qml, /\$PPID/);
    assert.match(qml, /shellPid: Quickshell\.processId/);
});

test("a window's screen can be null while a monitor is unplugged: screen.name is always guarded; a screen from the screens model is never null (AGY-04)", () => {
    const bad = [];
    const walk = d => {
        for (const e of fs.readdirSync(path.join(__dirname, "..", d), { withFileTypes: true })) {
            const f = path.join(d, e.name);
            if (e.isDirectory()) walk(f);
            else if (f.endsWith(".qml"))
                read(f).split("\n").forEach((l, i) => {
                    if (/(?<![?.\w])(?:\w+\.)?screen\.name\b/.test(l) && !/screen \? (?:\w+\.)?screen\.name|modelData\.screen\.name/.test(l)) bad.push(f + ":" + (i + 1));
                });
        }
    };
    for (const d of ["modules", "components"]) walk(d);
    assert.deepEqual(bad, []);
});

test("chat counts, Bluetooth battery and the command result sent to the AI are translated (AGY-05)", () => {
    assert.doesNotMatch(read("modules/ai/AiPanel.qml"), /\+ " tin"/);
    assert.doesNotMatch(read("modules/network/NetworkPopup.qml"), /"Pin " \+/);
    assert.doesNotMatch(read("modules/ai/MessageView.qml"), /Ai\.send\("Kết quả lệnh/);
});
