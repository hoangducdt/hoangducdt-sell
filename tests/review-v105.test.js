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

test("hints that point to a Settings page name a page that exists; Weather lives in General (AGY-06)", () => {
    const labels = [...read("modules/settings/SettingsWindow.qml").matchAll(/label: "([^"]+)"/g)].map(m => m[1]);
    const strings = [];
    const walk = d => {
        for (const e of fs.readdirSync(path.join(__dirname, "..", d), { withFileTypes: true })) {
            const f = path.join(d, e.name);
            if (e.isDirectory()) walk(f);
            else if (f.endsWith(".qml")) for (const m of read(f).matchAll(/I18n\.tr\("([^"]*→[^"]*)"/g)) strings.push([f, m[1]]);
        }
    };
    walk("modules");
    const bad = [];
    for (const [f, s] of strings) {
        for (const m of s.matchAll(/(?<!Steam \()Cài đặt → (.+)/g)) if (!labels.some(l => m[1] === l || /^[ .)→]/.test(m[1].slice(l.length)) && m[1].startsWith(l))) bad.push(f + ": " + m[0]);
        if (/Thời tiết/.test(s) && / → Thời tiết/.test(s) && !/(?:Cài đặt → |\(|ở )Chung → Thời tiết/.test(s)) bad.push(f + ": " + s);
    }
    assert.deepEqual(bad, []);
});

test("next to a per-screen scope, every setting kept for all screens is greyed out while one screen is picked (AGY-07)", () => {
    const bad = [];
    for (const f of ["modules/settings/pages/BarPage.qml", "modules/settings/pages/DockDesktopPage.qml"]) {
        const s = read(f), m = s.match(/ScreenScope \{ id: (\w+)/), from = m.index;
        const block = s.slice(from, s.indexOf("\n        ColumnLayout {", from));
        for (const row of block.split("SettingRow {").slice(1))
            if (/Cfg(?:Switch|Slider) \{/.test(row) && !row.includes("!" + m[1] + ".scoped")) bad.push(f + ": " + row.match(/key: "([^"]+)"/)[1]);
    }
    assert.deepEqual(bad, []);
});

test("panels that stay alive read the date from a clock, not a new Date() taken once (AGY-08)", () => {
    for (const f of ["modules/syspanel/SystemPanel.qml"]) {
        assert.doesNotMatch(read(f), /text:[^\n]*new Date\(\)/, f);
        assert.match(read(f), /SystemClock \{ id: today; precision: SystemClock\.Minutes; enabled: win\.open \}/, f);
    }
});

test("Esc does not close the share dialog while it is sending (AGY-09)", () => {
    assert.match(read("modules/apps/files/ShareDialog.qml"), /Keys\.onEscapePressed: if \(!root\.sending\) hide\(\)/);
});

test("image viewer: Open with waits for the probe and asks again for the new image; every toolbar button has a tooltip (AGY-10)", () => {
    const qml = read("modules/apps/view/ViewerWindow.qml");
    assert.match(qml, /RerunProcess \{\s*id: finder/);
    assert.match(qml, /onStreamFinished: \{ win\.info = V\.parseInfo\(text\); if \(win\.pickerOn\) win\.findHandlers\(\); \}/);
    assert.deepEqual(qml.split("\n").filter(l => /IconButton \{/.test(l) && !/tooltip:/.test(l)), []);
});

test("the dock blurs only when the theme is see-through; its icon shadows follow the theme (AGY-11)", () => {
    const blur = read("modules/dock/Dock.qml").split("\n").find(l => l.includes("BackgroundEffect.blurRegion"));
    assert.match(blur, /Theme\.transparency\.enabled/);
    assert.match(read("modules/dock/DockItem.qml"), /layer\.enabled: root\.isApp && Theme\.shadow\.enabled$/m);
});

test("lock and login screens ask twice before reboot / power off; the greeter runs only the power words it knows (AGY-12)", () => {
    const lock = read("modules/lock/LockSurface.qml"), greeter = read("modules/greeter/Greeter.qml");
    assert.match(lock, /function powerPress\(id: string\): void \{[\s\S]*?Sx\.needsConfirm\(id\)[\s\S]*?Sx\.press\(/);
    assert.match(lock, /onClicked: if \(!root\.preview\) root\.powerPress\(parent\.modelData\.id\)/);
    assert.match(greeter, /function power\(id: string\): void \{\s*if \(powerProc\.running \|\| !\["suspend", "reboot", "poweroff"\]\.includes\(id\)\) return;/);
});

test("a bar that goes away says so; hot corners give way only to a bar or dock that is on that screen (AGY-13)", () => {
    assert.match(read("modules/bar/Bar.qml"), /Component\.onDestruction: ShellState\.setBarShown\(modelData\?\.name \?\? "", false\)/);
    const t = read("theme/Theme.qml");
    assert.match(t, /function barOnScreen[^}]*Edge\.allowedScreens\(Config\.screensOf\("bar"\)/);
    assert.match(t, /function dockOnScreen[^}]*Edge\.allowedScreens\(Config\.screensOf\("dock"\)/);
    for (const f of ["modules/corners/Corners.qml", "modules/settings/pages/DockDesktopPage.qml"]) {
        assert.match(read(f), /Theme\.barOnScreen\(/, f);
        assert.match(read(f), /Theme\.dockOnScreen\(/, f);
        assert.doesNotMatch(read(f), /Config\.get\("dock\.enabled", true\) && Theme\.dockEdgeFor|Theme\.barOn \?/, f);
    }
});

test("RGB: a helper or an OpenRGB server that keeps dying is started again later and later, then left alone (B18)", () => {
    const react = read("services/RgbReact.qml"), rgb = read("services/Rgb.qml");
    assert.match(react, /if \(!engaged\) \{ if \(!mayEngage\(\)\) return; engage\(\); \}/);
    assert.match(react, /onExited: code => \{ if \(code !== 0 && root\.engaged\) root\.helperDied\(\); \}/);
    assert.match(react, /Proc\.restartPlan\(\{ fails: helperFails, since: helperSince \}/);
    assert.match(rgb, /id: server[\s\S]*?onExited: if \(root\.active\) root\.serverDied\(\)/);
    assert.match(rgb, /Proc\.restartPlan\(\{ fails: serverFails, since: serverSince \}/);
});

test("orbit links draw once and stop while Theme.calm, and draw again when what they show changes (AGY-02)", () => {
    const q = read("components/OrbitLinks.qml");
    assert.match(q, /Timer \{[^}]*running: root\.live && !Theme\.calm/);
    assert.match(q, /onLinksChanged: if \(live\) requestPaint\(\)/);
    assert.match(q, /function onCalmChanged\(\): void \{ if \(root\.live\) root\.requestPaint\(\); \}/);
});

function winSession() {
    const qml = read("services/WinSession.qml");
    const save = /function saveThen\(argv: var\): void \{([\s\S]*?)\n {4}\}/.exec(qml)[1];
    const exit = /id: writer\s*onExited: \{([^\n]*)\}/.exec(qml)[1].replace(/root\./g, "");
    const ran = [];
    const s = { after: null, file: "/f", writer: { running: false }, W: { snapshot: () => ({}) }, Niri: {}, Quickshell: { execDetached: a => ran.push(a) }, store: { reload() {} }, JSON };
    const call = new Function("s", "argv", "with (s) {" + save + "}");
    const done = new Function("s", "with (s) {" + exit + "}");
    return { ran, s, saveThen: argv => call(s, argv), exited: () => { s.writer.running = false; done(s); } };
}
test("a command waiting on the window-session save is kept while a save is already being written (B12)", () => {
    const w = winSession();
    w.saveThen(null);
    w.saveThen(["systemctl", "reboot"]);
    w.exited();
    assert.deepEqual(w.ran, [["systemctl", "reboot"]]);
});
test("power commands asked while the session is being saved: the later one replaces the earlier, and only it runs, once (B12, Codex)", () => {
    const w = winSession();
    w.saveThen(["systemctl", "reboot"]);
    w.saveThen(["systemctl", "poweroff"]);
    w.saveThen(null);
    w.exited();
    assert.deepEqual(w.ran, [["systemctl", "poweroff"]]);
    w.exited();
    assert.deepEqual(w.ran, [["systemctl", "poweroff"]], "never twice");
});

test("wallpaper resolution over IPC: a value that is not JSON is refused with a reason, not a thrown error (F8)", () => {
    assert.match(read("shell.qml"), /function resolution\(screens: string, value: string\): string \{\s*let v;\s*try \{ v = JSON\.parse\(value\); \} catch \(e\) \{ return "bad value: " \+ e\.message; \}/);
});

test("no screen tells people to include niri/sell.kdl itself: the shell writes sell-binds.kdl from it (F7)", () => {
    const qml = [];
    const walk = d => { for (const e of fs.readdirSync(path.join(__dirname, "..", d), { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (f.endsWith(".qml")) qml.push(read(f)); } };
    walk("modules");
    for (const s of [...qml, read("lib/i18n.js")]) assert.doesNotMatch(s, /include niri\/sell\.kdl|Đọc từ niri\/sell\.kdl/);
});

test("B20: openrgb writes its refusals to stdout, so the shell reads both streams before judging an apply", () => {
    for (const f of ["services/Rgb.qml", "services/RgbReact.qml"]) {
        const src = read(f);
        const proc = /Process \{\s*id: (applier|direct)\b[\s\S]*?\n {4}\}/.exec(src);
        assert.ok(proc, f);
        assert.match(proc[0], /stdout: StdioCollector \{ id: \w+Out \}/, f);
        assert.match(proc[0], /onExited: code => [^\n]*\w+Out\.text/, f);
    }
});

test("B20 (Codex): turning RGB off mid-apply drops the queued per-device calls, so no command runs after it", () => {
    const qml = read("services/Rgb.qml");
    const off = /onActiveChanged: \{[\s\S]*?else \{([^\n]*)\}/.exec(qml);
    assert.ok(off, "the off branch");
    assert.match(off[1], /applyLater\.stop\(\)/);
    assert.match(off[1], /steps = \[\]/);
    assert.match(qml, /function stepDone\(code: int, err: string\): void \{\s*if \(!active\) \{ steps = \[\]; return; \}/);
});
