const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../lib/recordings.js");

test("recordings: find -printf '%T@\\t%s\\t%p\\0' → newest first, video files only, at most `max`; junk skipped", () => {
    const text = "1700000000.5\t1048576\t/v/Recordings/rec-a.mp4\0" +
                 "1700000100.0\t10\t/v/Recordings/notes.txt\0" +
                 "1700000200.25\t2048\t/v/Recordings/rec b\tx.mkv\0" +
                 "garbage\0" + "1700000050\t5\t/v/Recordings/c.webm\0";
    const l = R.parse(text, 2);
    assert.deepEqual(l.map(x => x.name), ["rec b\tx.mkv", "c.webm"]);
    assert.equal(l[0].path, "/v/Recordings/rec b\tx.mkv");
    assert.equal(l[0].time, 1700000200250);
    assert.equal(l[0].size, 2048);
    assert.equal(R.parse(text, 10).length, 3);
    assert.deepEqual(R.parse("", 5), []);
});

test("recordings: the listing command keeps the folder an argument (no shell text)", () => {
    const a = R.listArgv("/home/u/Videos/Recordings");
    assert.equal(a[0], "find");
    assert.ok(a.includes("/home/u/Videos/Recordings"));
    assert.ok(!a.some(x => /[;|&$`]/.test(x) && x !== "%T@\\t%s\\t%p\\0"));
});

test("replayArgv: gsr in replay mode into the folder, length clamped, audio only when asked", () => {
    const a = R.replayArgv({ seconds: 30, audio: true, output: "DP-1", dir: "/v/Recordings" });
    assert.deepEqual(a.slice(0, 3), ["gpu-screen-recorder", "-w", "DP-1"]);
    assert.equal(a[a.indexOf("-r") + 1], "30");
    assert.equal(a[a.indexOf("-o") + 1], "/v/Recordings");
    assert.equal(a[a.indexOf("-a") + 1], "default_output");
    assert.equal(a[a.indexOf("-bm") + 1], "cbr", "constant bitrate: the RAM it takes is known");
    const b = R.replayArgv({ seconds: 99999, audio: false, output: "", dir: "/v" });
    assert.equal(b[2], "screen");
    assert.equal(b[b.indexOf("-r") + 1], "600");
    assert.equal(b.indexOf("-a"), -1, "no audio unless asked");
    assert.equal(R.replayArgv({ seconds: "x", dir: "/v" })[R.replayArgv({ seconds: "x", dir: "/v" }).indexOf("-r") + 1], "30");
    assert.equal(R.replayArgv({ seconds: 1, dir: "/v" })[R.replayArgv({ seconds: 1, dir: "/v" }).indexOf("-r") + 1], "5");
});

test("replayWanted: only when turned on, with gsr, not locked, not on battery, not while a normal recording runs", () => {
    const on = { enabled: true, tool: "gpu-screen-recorder", locked: false, onBattery: false, recording: false };
    assert.equal(R.replayWanted(on), true);
    assert.equal(R.replayWanted({ ...on, enabled: false }), false);
    assert.equal(R.replayWanted({ ...on, tool: "wf-recorder" }), false, "wf-recorder has no replay mode");
    assert.equal(R.replayWanted({ ...on, locked: true }), false, "nothing kept while the screen is locked");
    assert.equal(R.replayWanted({ ...on, onBattery: true }), false, "the GPU encoder stays off on battery");
    assert.equal(R.replayWanted({ ...on, recording: true }), false);
});

test("newestReplay: the replay file written since the save was asked", () => {
    const list = R.parse("1000.5\t10\t/v/Replay_old.mp4\0" + "2000.0\t20\t/v/Replay_new.mp4\0" + "2001.0\t5\t/v/rec-x.mp4\0", 0);
    assert.equal(R.newestReplay(list, 1999000).path, "/v/Replay_new.mp4");
    assert.equal(R.newestReplay(list, 2500000), null);
});

test("replayEndNote: an end not asked for is said with gsr's error; a stop / restart is not", () => {
    const R = require("../lib/recordings.js");
    const err = "gsr info: using h264\n[h264_nvenc] InitializeEncoder failed: out of memory (10):\ngsr error: Could not open video codec: Cannot allocate memory\n";
    assert.equal(R.replayEndNote({ stopping: true, code: 0, stderr: err }), null);
    assert.equal(R.replayEndNote({ restarting: true, code: 1, stderr: err }), null);
    assert.equal(R.replayEndNote({ code: 1, stderr: err }), "gsr error: Could not open video codec: Cannot allocate memory");
    assert.equal(R.replayEndNote({ code: 0, stderr: "" }), "");
    const q = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/Recorder.qml"), "utf8");
    assert.match(q, /Rec\.replayEndNote\(/);
});

test("recordings: only gpu-screen-recorder can pause (SIGUSR2, normal recording); wf-recorder documents none", () => {
    assert.equal(R.canPause("gpu-screen-recorder"), true);
    assert.equal(R.canPause("wf-recorder"), false);
    assert.equal(R.canPause(""), false);
});

test("recordings: elapsed time leaves out the pauses and stands still while paused", () => {
    assert.equal(R.elapsedMs({ startedAt: 1000, pausedMs: 10000, pausedAt: 0, now: 61000 }), 50000);
    assert.equal(R.elapsedMs({ startedAt: 1000, pausedMs: 0, pausedAt: 31000, now: 99000 }), 30000);
    assert.equal(R.elapsedMs({ startedAt: 1000, pausedMs: 5000, pausedAt: 31000, now: 99000 }), 25000);
    assert.equal(R.elapsedMs({ startedAt: 5000, pausedMs: 0, pausedAt: 0, now: 1000 }), 0);
    assert.equal(R.elapsedMs({ startedAt: 0, now: 1000 }), 0);
});

test("recordings: how a recording ended — discarded, saved, or nothing written", () => {
    assert.equal(R.endAction({ discard: true, ranMs: 9000, code: 0 }), "discard");
    assert.equal(R.endAction({ discard: true, ranMs: 100, code: 1 }), "discard");
    for (const code of [0, 2, 130]) assert.equal(R.endAction({ discard: false, ranMs: 9000, code }), "saved");
    assert.equal(R.endAction({ discard: false, ranMs: 9000, code: 1 }), "none");
    assert.equal(R.endAction({ discard: false, ranMs: 800, code: 0 }), "none");
});

test("recordings: a recorder that stops by itself on an error after it started is told, a cancelled region pick stays quiet (B19)", () => {
    assert.equal(R.endAction({ discard: false, armed: true, ranMs: 600000, code: 1 }), "failed");
    assert.equal(R.endAction({ discard: false, armed: true, ranMs: 200, code: 1 }), "failed");
    assert.equal(R.endAction({ discard: false, armed: false, ranMs: 9000, code: 1 }), "none");
    assert.equal(R.endAction({ discard: true, armed: true, ranMs: 9000, code: 1 }), "discard");
    for (const code of [0, 2, 130]) assert.equal(R.endAction({ discard: false, armed: true, ranMs: 9000, code }), "saved");
});

test("bar: the recording clock and its buttons are one chip, not one chip each", () => {
    const s = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "modules/bar/RecordIndicator.qml"), "utf8");
    assert.match(s, /\nStyledRect \{\n {4}id: root/);
    assert.equal((s.match(/\bBarChip \{/g) || []).length, 1);
    assert.equal((s.match(/\bChipAction \{/g) || []).length, 3);
    assert.ok(s.lastIndexOf("ChipAction {") < s.indexOf("BarChip {"), "the buttons first, the clock last");
});

test("bar: while recording the clock is not a second stop / pause button", () => {
    const s = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "modules/bar/RecordIndicator.qml"), "utf8");
    const chip = s.slice(s.indexOf("BarChip {"));
    assert.match(chip, /interactive: !Recorder\.recording/);
    assert.doesNotMatch(chip, /Recorder\.stop|pause_circle|radio_button_checked/);
    assert.equal((s.match(/Recorder\.stop\(\)/g) || []).length, 1);
});

test("Recorder: pause / resume only once the recorder itself runs", () => {
    const s = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/Recorder.qml"), "utf8");
    assert.match(s, /readonly property bool canPause: Rec\.canPause\(tool\) && armed/);
    for (const m of s.matchAll(/exec (gpu-screen-recorder|wf-recorder)/g)) {
        const before = s.slice(Math.max(0, m.index - 40), m.index);
        assert.match(before, /echo @armed; $/, "no @armed right before: " + before);
    }
    assert.match(s, /if \(line === "@armed"\) \{ root\.armed = true; root\.startedAt = Date\.now\(\); \}/);
    assert.match(s, /paused = false; pausedAt = 0; pausedMs = 0; discarding = false; armed = false;/);
});

test("Recorder: the pause signal is ignored, not trapped; the time shows from @armed only (audit 9)", () => {
    const s = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/Recorder.qml"), "utf8");
    assert.match(s, /const script = 'trap "" USR2; /);
    assert.doesNotMatch(s, /trap : USR2/);
    assert.match(s, /function elapsedMs\(\): real \{ return armed \? Rec\.elapsedMs\(/);
});

test("parseProbe: tools, Videos folder and how gsr can capture", () => {
    assert.deepEqual(R.parseProbe("gsr=/usr/bin/gpu-screen-recorder\nwf=/usr/bin/wf-recorder\nvideos=/home/u/Videos\ncap=portal\n"),
        { gsr: true, wf: true, slurp: false, videos: "/home/u/Videos", capture: "portal" });
    assert.equal(R.parseProbe("gsr=/usr/bin/gpu-screen-recorder\nwf=\nvideos=\ncap=screen\ncap=DP-1|2560x1440\ncap=portal\n").capture, "kms");
    assert.equal(R.parseProbe("gsr=/usr/bin/gpu-screen-recorder\nwf=\nvideos=\ncap=/dev/video0\n").capture, "");
    assert.deepEqual(R.parseProbe("gsr=\nwf=\nvideos=\n"), { gsr: false, wf: false, slurp: false, videos: "", capture: "" });
});

test("recording a region needs slurp, which is optional now: the probe looks for it, the tile is off without it, a call without it says so", () => {
    assert.equal(R.parseProbe("gsr=/usr/bin/gpu-screen-recorder\nslurp=/usr/bin/slurp\n").slurp, true);
    assert.equal(R.parseProbe("gsr=/usr/bin/gpu-screen-recorder\nslurp=\n").slurp, false);
    const read = f => require("node:fs").readFileSync(require("node:path").join(__dirname, "..", f), "utf8");
    const svc = read("services/Recorder.qml");
    assert.match(svc, /echo "slurp=\$\(command -v slurp\)"/);
    assert.match(svc, /readonly property bool canRegion: available && probe\.slurp/);
    assert.match(svc, /if \(mode === "region" && !canRegion\) \{ Quickshell\.execDetached\(Proc\.notifyArgv\(I18n\.tr\("Chưa cài %1"\)\.arg\("slurp"\)\)\); return; \}/);
    assert.match(read("modules/syspanel/SystemPanel.qml"), /avail: Recorder\.canRegion && !Recorder\.recording\n\s*icon: "crop_free"/);
    assert.doesNotMatch(read("packages/required.txt"), /^slurp$/m);
    assert.match(read("packages/optional.txt"), /^## record \|[^\n]*\n(?:[^#\n][^\n]*\n)*slurp\n/m);
});

test("pickTool: gsr when it captures monitors, else wf-recorder, else gsr through the portal", () => {
    assert.deepEqual(R.pickTool({ gsr: true, wf: true, capture: "kms" }), { tool: "gpu-screen-recorder", portal: false });
    assert.deepEqual(R.pickTool({ gsr: true, wf: true, capture: "portal" }), { tool: "wf-recorder", portal: false });
    assert.deepEqual(R.pickTool({ gsr: true, wf: false, capture: "portal" }), { tool: "gpu-screen-recorder", portal: true });
    assert.deepEqual(R.pickTool({ gsr: false, wf: true, capture: "" }), { tool: "wf-recorder", portal: false });
    assert.deepEqual(R.pickTool({ gsr: true, wf: false, capture: "" }), { tool: "", portal: false });
});

test("replayArgv through the portal: no output, the portal session restored from a token file", () => {
    const a = R.replayArgv({ seconds: 30, portal: true, token: "/s/gsr-portal-token", dir: "/v" });
    assert.equal(a[a.indexOf("-w") + 1], "portal");
    assert.equal(a[a.indexOf("-restore-portal-session") + 1], "yes");
    assert.equal(a[a.indexOf("-portal-session-token-filepath") + 1], "/s/gsr-portal-token");
});
