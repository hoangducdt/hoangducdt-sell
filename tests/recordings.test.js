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

// 5.42 replay buffer (gpu-screen-recorder -r): the last N seconds kept in RAM, saved on demand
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

// found checking 5.42 for real (2026-12-10): gpu-screen-recorder that could not start (NVENC out of
// memory — Ollama held the VRAM) ended at once and the shell said nothing: no chip, no word.
// An end the shell did not ask for is said, with the recorder's own last line.
test("replayEndNote: an end not asked for is said with gsr's error; a stop / restart is not", () => {
    const R = require("../lib/recordings.js");
    const err = "gsr info: using h264\n[h264_nvenc] InitializeEncoder failed: out of memory (10):\ngsr error: Could not open video codec: Cannot allocate memory\n";
    assert.equal(R.replayEndNote({ stopping: true, code: 0, stderr: err }), null);
    assert.equal(R.replayEndNote({ restarting: true, code: 1, stderr: err }), null);
    assert.equal(R.replayEndNote({ code: 1, stderr: err }), "gsr error: Could not open video codec: Cannot allocate memory");
    assert.equal(R.replayEndNote({ code: 0, stderr: "" }), "");    // ended by itself, nothing said: still told
    const q = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/Recorder.qml"), "utf8");
    assert.match(q, /Rec\.replayEndNote\(/);
});
