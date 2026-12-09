// A widget that refreshes on a timer draws one frame per refresh, not an animation: every frame of the
// desktop widget makes niri recompose the output (blur passes included), so a 2 s gauge animation kept
// the GPU at 10–20 % and the GPU reading itself jumped by the frames it caught (15 → 23 → 31 %).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const src = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

test("CircularProgress can be told not to animate its value", () => {
    const s = src("components/CircularProgress.qml");
    assert.match(s, /property bool animated: true/);
    assert.match(s, /Behavior on value \{[^}]*enabled: root\.animated/);
});

test("the usage widget refreshes without animating (rings, bars)", () => {
    const s = src("modules/widgets/UsageWidget.qml");
    assert.match(s, /CircularProgress \{[^}]*animated: false/);
    assert.doesNotMatch(s, /Behavior on width/);
});

test("dashboard orbit: stepped ~10 times a second, not a JS re-placement of every planet each frame", () => {
    const s = src("modules/dashboard/Overview.qml");
    assert.doesNotMatch(s, /NumberAnimation on angle/);
    const m = s.match(/Timer \{[^}]*interval: (\d+)[^}]*centre\.angle/);
    assert.ok(m, "no stepping Timer");
    assert.ok(+m[1] >= 80, m[1]);
    assert.match(m[0], /running: root\.want && !satHover\.hovered && !Theme\.calm/);
});

// nvidia-smi's line and the 2 s Timer came at different moments: two redraws of every window
// showing the numbers each period. The line is kept aside and applied on the Timer's beat.
test("SysInfo: the nvidia-smi stream does not set `gpu` itself", () => {
    const s = require("node:fs").readFileSync(__dirname + "/../services/SysInfo.qml", "utf8");
    const parser = s.slice(s.indexOf("id: nvStream"), s.indexOf("id: df"));
    assert.doesNotMatch(parser, /root\.gpu\s*=/);
    assert.match(parser, /root\.nvLast\s*=/);
    assert.match(s, /nvidiaStream\(probe\)\)\s*\{[^}]*gpu = Sys\.smoothGpu\(gpu, nvLast\)/);
});

// Qt's threaded render loop gives each of the shell's ~26 windows its own render thread; on a
// still screen (paused video, image wallpaper) they cost qs 13–14 % CPU waiting on the compositor,
// 4 % with a video playing. The basic loop: 0.6 % in both (measured 02/12, docs/4.13).
test("shell.qml selects the basic render loop", () => {
    const s = require("node:fs").readFileSync(__dirname + "/../shell.qml", "utf8");
    assert.match(s, /^\/\/@ pragma Env QSG_RENDER_LOOP=basic$/m);
});

// audit 4 R5#P1: on a still screen niri sends a surface's frame callback about once a second; Qt
// Wayland's 100 ms timeout marked every window unexposed in between, and each callback "exposed" it
// again — all ~20 windows redrew once a second (qs 1.34 % CPU idle). A timeout above niri's 1 s keeps
// them exposed: 0 redraws idle, 0.23 % (measured 05/12); a frame still waits ≤ ~120 ms with the
// screens off (Qt's own swap wait), panels open as before.
test("shell.qml: Qt Wayland's frame-callback timeout above niri's once-a-second callbacks", () => {
    const s = require("node:fs").readFileSync(__dirname + "/../shell.qml", "utf8");
    const m = /^\/\/@ pragma Env QT_WAYLAND_FRAME_CALLBACK_TIMEOUT=(\d+)$/m.exec(s);
    assert.ok(m, "pragma missing");
    assert.ok(Number(m[1]) > 1500, "above niri's ~1 s");
});

test("bar clock: seconds only while someone can see them — not with the screens dimmed / off or locked (audit 3 R5#1)", () => {
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/bar/Clock.qml"), "utf8");
    assert.match(src, /precision: root\.seconds && !Idle\.blanking && !ShellState\.locked \? SystemClock\.Seconds : SystemClock\.Minutes/);
    assert.equal(require("../lib/defaults.js").DEFAULTS.bar.clock.seconds, false, "off by default (its cost is said in Settings)");
});

test("system readings: every 2 s while the Performance tab / a widget's settings is open, every 5 s for the bar chip and desktop widgets (audit 3 R5#1)", () => {
    const S = require("../lib/sysinfo.js");
    assert.equal(S.period({}), S.GLANCE_MS);
    assert.equal(S.period({ 1: S.needsOf(["cpu"], true), 2: S.needsOf(null, true) }), 5000);
    assert.equal(S.period({ 1: S.needsOf(["cpu"], true), 2: S.needsOf(null, false) }), 2000);
    assert.match(src("modules/widgets/UsageWidget.qml"), /SysInfo\.acquire\([^;]*, true\)/);
    assert.match(src("modules/bar/BarSysmon.qml"), /SysInfo\.acquire\(items, true\)/);
    assert.match(src("services/SysInfo.qml"), /interval: Sys\.period\(root\.holders\)/);
});

test("rolling clocks: the seconds change at once — only hours / minutes roll (a roll every second redrew the bar ~27 times a second) (audit 3 R5#1)", () => {
    assert.match(src("components/RollingText.qml"), /Behavior on y \{ enabled: Theme\.animScale > 0 && \(root\.stillFrom < 0 \|\| cell\.index < root\.stillFrom\);/);
    assert.match(src("modules/bar/Clock.qml"), /stillFrom: root\.seconds \? root\.time\.lastIndexOf\(":"\) \+ 1 : -1/);
    assert.match(src("modules/bar/Clock.qml"), /still: true \}\] : \[\]/);
    assert.match(src("modules/widgets/WidgetBody.qml"), /stillFrom: clk\.sec \? text\.lastIndexOf\(":"\) \+ 1 : -1/);
    assert.match(src("modules/widgets/WidgetBody.qml"), /precision: clk\.sec && !Idle\.blanking \? SystemClock\.Seconds/);
});

test("rolling text / split clock keep their cells across a tick: models are counts, not fresh arrays (each tick rebuilt ~100 objects per clock) (audit 3 R5#1)", () => {
    const r = src("components/RollingText.qml");
    assert.match(r, /model: root\.text\.length/);
    assert.doesNotMatch(r, /split\(""\)/);
    assert.match(src("modules/bar/Clock.qml"), /model: split\.cells\.length/);
});

test("bar clock: every face the Loader can pick is defined in the file", () => {
    const c = src("modules/bar/Clock.qml");
    const used = [...c.matchAll(/:\s*(\w+C)\b/g)].map(m => m[1]).filter(x => /^[a-z]/.test(x));
    for (const id of new Set(used)) assert.match(c, new RegExp(`id: ${id}\\b`), id);
});

test("desktop calendar / media widgets without a card draw with the widget's palette (dark over the wallpaper in light mode) (5.37)", () => {
    const w = src("modules/widgets/WidgetBody.qml");
    assert.match(w, /MonthCalendar \{ anchors\.centerIn: parent; pal: win\.pal;/);
    assert.match(w, /MediaCard \{[^}]*pal: win\.pal \}/);
    for (const f of ["components/MonthCalendar.qml", "modules/dashboard/MediaCard.qml"]) {
        const s = src(f);
        assert.match(s, /property var pal: Theme\.colors/);
        assert.equal((s.match(/Theme\.colors\./g) || []).length, 0, f + ": every colour through pal");
    }
});

test("AI panel 'keep open': input only over the panel, keyboard on demand, outside clicks don't close it, off on close (5.35: drag files in on a single screen)", () => {
    const a = src("modules/ai/AiPanel.qml");
    assert.match(a, /mask: kept \? keptMask : null/);
    assert.match(a, /Region \{ id: keptMask; item: card\.panel \}/);
    assert.match(a, /kept \? WlrKeyboardFocus\.OnDemand : WlrKeyboardFocus\.Exclusive/);
    assert.match(a, /enabled: !FilePicker\.busy && !win\.kept; onClicked: win\.close\(\)/);
    assert.match(a, /\} else kept = false/);
});
