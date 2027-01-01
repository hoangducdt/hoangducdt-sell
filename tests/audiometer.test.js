const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../lib/audiometer.js");

test("meterArgv: builds isolated python3 argv with deduped valid targets", () => {
    assert.deepEqual(
        M.meterArgv("/app/scripts/audio-meter.py", ["s:a.monitor", "i:42", "s:a.monitor", "bad", ""]),
        ["python3", "-I", "/app/scripts/audio-meter.py", "s:a.monitor", "i:42"]
    );
    assert.deepEqual(M.meterArgv("/app/scripts/audio-meter.py", []), []);
    assert.deepEqual(M.meterArgv("", ["s:a"]), []);
});

test("meterArgv: caps target list to MAX_TARGETS", () => {
    const many = Array.from({ length: 20 }, (_, i) => "s:dev" + i);
    const argv = M.meterArgv("/p.py", many);
    assert.equal(argv.length, 3 + M.MAX_TARGETS);
});

test("parseLine: parses key and clamped level", () => {
    assert.deepEqual(M.parseLine("s:alsa.monitor 0.452"), { key: "s:alsa.monitor", level: 0.452 });
    assert.deepEqual(M.parseLine("i:99 1.5"), { key: "i:99", level: 1 });
    assert.deepEqual(M.parseLine("i:99 -0.2"), { key: "i:99", level: 0 });
    assert.equal(M.parseLine(""), null);
    assert.equal(M.parseLine("onlykey"), null);
    assert.equal(M.parseLine("s:a nan"), null);
});

test("targetsFor: selects only targets visible on the active tab", () => {
    const sinks = [{ monitor: "sink1.monitor" }, { monitor: "sink2.monitor" }];
    const sources = [{ name: "mic1", isMonitor: false }, { name: "sink1.monitor", isMonitor: true }];
    const streams = [{ id: 10 }, { id: 11 }];
    const routes = { "10": { input: 501 }, "11": { input: 502 } };
    const recs = [{ source: "mic1" }, { source: "sink1.monitor" }];

    assert.deepEqual(M.targetsFor(0, sinks, sources, streams, routes, recs, false), ["s:sink1.monitor", "s:sink2.monitor"]);
    assert.deepEqual(M.targetsFor(1, sinks, sources, streams, routes, recs, false), []);
    assert.deepEqual(M.targetsFor(2, sinks, sources, streams, routes, recs, false), ["s:mic1"]);
    assert.deepEqual(M.targetsFor(2, sinks, sources, streams, routes, recs, true), ["s:mic1", "s:sink1.monitor"]);
    assert.deepEqual(M.targetsFor(3, sinks, sources, streams, routes, recs, false), ["i:501", "i:502"]);
    assert.deepEqual(M.targetsFor(4, sinks, sources, streams, routes, recs, false), ["s:mic1", "s:sink1.monitor"]);
    assert.deepEqual(M.targetsFor(5, sinks, sources, streams, routes, recs, false), []);
});

test("A4: sell-meter peak detect stream does not trigger Privacy mic indicator", () => {
    const Privacy = require("../lib/privacy.js");
    const AS = require("../lib/audiostreams.js");
    const links = [
        { active: true, source: { cls: "Audio/Source" }, target: { cls: "Stream/Input/Audio", props: { "application.name": "sell-meter", "media.name": "Peak detect", "application.process.binary": "parec" } } },
        { active: true, source: { cls: "Audio/Source" }, target: { cls: "Stream/Input/Audio", props: { "application.name": "OBS", "media.name": "Mic/Aux" } } }
    ];
    const u = Privacy.usage(links, [], AS.streamInfo);
    assert.deepEqual(u.mic, ["OBS"]);
});

test("the meter stops even when the signal lands while it holds its own lock, and takes its recorder with it", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sell-meter-"));
    try {
        fs.writeFileSync(path.join(d, "parec"), "#!/bin/sh\necho $$ > \"$METER_PID\"\nexec sleep 30\n", { mode: 0o755 });
        const drive = [
            "import importlib.util, os, signal, sys, threading, time",
            "spec = importlib.util.spec_from_file_location('meter', sys.argv.pop(1)); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)",
            "real = m.LOCK",
            "class Lock:",
            "    def __enter__(self):",
            "        real.acquire()",
            "        if threading.current_thread() is threading.main_thread() and os.path.exists(os.environ['METER_PID']) and not m.STOP.is_set(): time.sleep(0.2); os.kill(os.getpid(), signal.SIGTERM)",
            "    def __exit__(self, *a): real.release()",
            "m.LOCK = Lock()",
            "sys.exit(m.main())",
        ].join("\n");
        const pid = path.join(d, "pid");
        const r = spawnSync("python3", ["-I", "-c", drive, path.join(__dirname, "../scripts/audio-meter.py"), "s:mic"], { env: { ...process.env, PATH: d + ":" + process.env.PATH, METER_PID: pid }, timeout: 5000, killSignal: "SIGKILL", encoding: "utf8" });
        const rec = Number(fs.readFileSync(pid, "utf8"));
        let alive = true;
        for (let i = 0; i < 20 && alive; i++) { try { if (/^State:\s+Z/m.test(fs.readFileSync(`/proc/${rec}/status`, "utf8"))) alive = false; else Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50); } catch { alive = false; } }
        if (alive) process.kill(rec, "SIGKILL");
        assert.equal(r.status, 0, r.stderr || String(r.signal));
        assert.equal(alive, false, "the recorder was left running");
    } finally { fs.rmSync(d, { recursive: true }); }
});
