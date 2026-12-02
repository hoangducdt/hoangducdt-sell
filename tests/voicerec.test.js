const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path"), { spawnSync } = require("node:child_process");

const py = code => spawnSync("python3", ["-I", "-c", `import importlib.util as u, sys
s = u.spec_from_file_location("vr", ${JSON.stringify(path.join(__dirname, "../scripts/voice-rec.py"))}); m = u.module_from_spec(s); s.loader.exec_module(m)
${code}`], { encoding: "utf8" });

test("voice-rec: the default source when it exists, else the first real microphone (never a monitor); none → None", () => {
    const r = py(`print(m.pick_source(["a.monitor", "mic1", "mic2"], "mic2"), m.pick_source(["a.monitor", "mic1"], ""), m.pick_source(["a.monitor", "mic1"], "gone"), m.pick_source(["a.monitor"], ""))`);
    assert.equal(r.stdout.trim(), "mic2 mic1 mic1 None", r.stderr);
});

test("voice-rec: level is 0 for silence, rises with loudness, stays within 0..1", () => {
    const r = py(`import array
print(m.level(array.array("h", [0]*800)), round(m.level(array.array("h", [1000]*800)), 2) > 0.3, m.level(array.array("h", [32767]*800)) <= 1.0)`);
    assert.equal(r.stdout.trim(), "0.0 True True", r.stderr);
});

test("voice-rec: no default → a USB/Bluetooth headset mic before the board's analog input; pw-record runs with --raw", () => {
    const r = py(`print(m.pick_source(["alsa_input.pci-0.analog-stereo", "alsa_input.usb-Razer.analog-stereo"], ""))`);
    assert.equal(r.stdout.trim(), "alsa_input.usb-Razer.analog-stereo", r.stderr);
    // (without --raw, pw-record writes an AU stream to stdout: big-endian samples read as noise)
    assert.match(require("node:fs").readFileSync(path.join(__dirname, "../scripts/voice-rec.py"), "utf8"), /\["pw-record", "--raw",/);
});

test("voice-rec: the stop signal is caught before anything else runs (a quick start/stop never shows 'Ghi âm lỗi (1)')", () => {
    const src = require("node:fs").readFileSync(path.join(__dirname, "../scripts/voice-rec.py"), "utf8");
    assert.ok(src.indexOf("signal.signal(signal.SIGINT") < src.indexOf('subprocess.run(["pactl", "get-default-source"]'));
    assert.match(src, /except FileNotFoundError:[\s\S]*return 4/);
});
