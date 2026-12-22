const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../lib/micclean.js");
const P = require("../lib/privacy.js");

test("conf: noise suppression on, gain control off, the far end is never linked to a speaker", () => {
    const c = M.conf("alsa_input.pci-0.analog-stereo");
    assert.match(c, /name = libpipewire-module-echo-cancel/);
    assert.match(c, /webrtc\.noise_suppression = true/);
    assert.match(c, /webrtc\.high_pass_filter = true/);
    assert.match(c, /webrtc\.gain_control = false/);
    assert.match(c, /target\.object = "alsa_input\.pci-0\.analog-stereo"/);
    assert.match(c, /node\.dont-fallback = true/);
    assert.equal((c.match(/node\.autoconnect = false/g) || []).length, 2);
    assert.ok(!/monitor\.mode\s*=\s*true/.test(c));
    assert.ok(!/media\.class\s*=\s*"?Audio\/Sink/.test(c));
    let depth = 0;
    for (const ch of c) { if ("{[".includes(ch)) depth++; if ("}]".includes(ch)) depth--; assert.ok(depth >= 0); }
    assert.equal(depth, 0);
});

test("conf: a name that could break out of the string is never written", () => {
    assert.ok(!M.conf('x" } evil = { "').includes("evil"));
    assert.ok(!M.conf("a\nb").includes("target.object"));
});

test("isHardwareSource: cards, USB and Bluetooth mics; not ours, not virtual ones, not other modules' outputs", () => {
    assert.equal(M.isHardwareSource({ name: "alsa_input.usb-x", properties: {} }), true);
    assert.equal(M.isHardwareSource({ name: "bluez_input.AA", properties: {} }), true);
    assert.equal(M.isHardwareSource({ name: "x", properties: { "device.id": "4" } }), true);
    assert.equal(M.isHardwareSource({ name: M.NODE, properties: { "device.id": "4" } }), false);
    assert.equal(M.isHardwareSource({ name: "alsa_input.x", properties: { "node.virtual": "true" } }), false);
    assert.equal(M.isHardwareSource({ name: "bluez_input.AA", properties: { "node.link-group": "loopback-1", "node.virtual": "false" } }), true);
    assert.equal(M.isHardwareSource({ name: "easyeffects_source", properties: {} }), false);
    assert.equal(M.isHardwareSource(null), false);
});

test("pickTarget: the wanted mic, else the default, else the first; none → empty", () => {
    assert.equal(M.pickTarget(["a", "b"], "b", "a"), "b");
    assert.equal(M.pickTarget(["a", "b"], "gone", "b"), "b");
    assert.equal(M.pickTarget(["a", "b"], "gone", M.NODE), "a");
    assert.equal(M.pickTarget([], "a", "a"), "");
});

test("sourcesChanged: unplugged mic → move to another; wanted mic back → return to it; none left → wait", () => {
    assert.equal(M.sourcesChanged({ names: ["b"], active: "a", wanted: "a", current: M.NODE }), "b");
    assert.equal(M.sourcesChanged({ names: ["a", "b"], active: "b", wanted: "a", current: M.NODE }), "a");
    assert.equal(M.sourcesChanged({ names: ["a", "b"], active: "a", wanted: "a", current: M.NODE }), "");
    assert.equal(M.sourcesChanged({ names: [], active: "a", wanted: "a", current: "" }), "");
});

test("moveArgs: only our capture stream, only to a safe name that is not ours", () => {
    assert.deepEqual(M.moveArgs(12, "alsa_input.x"), ["pw-metadata", "12", "target.object", "alsa_input.x"]);
    assert.equal(M.moveArgs(undefined, "alsa_input.x"), null);
    assert.equal(M.moveArgs(12, M.NODE), null);
    assert.equal(M.moveArgs(12, 'a"b'), null);
});

test("userOverrode: only a default chosen by someone else after ours was in place", () => {
    assert.equal(M.userOverrode(true, "alsa_input.x"), true);
    assert.equal(M.userOverrode(true, M.NODE), false);
    assert.equal(M.userOverrode(true, ""), false);
    assert.equal(M.userOverrode(false, "alsa_input.x"), false);
});

test("defaultArgs: the default is put back by name; nothing chosen before → the choice is removed", () => {
    assert.deepEqual(M.defaultArgs("alsa_input.x"), ["pw-metadata", "-n", "default", "0", "default.configured.audio.source", '{"name":"alsa_input.x"}', "Spa:String:JSON"]);
    assert.deepEqual(M.defaultArgs(""), ["pw-metadata", "-n", "default", "-d", "0", "default.configured.audio.source"]);
});

test("parseState: junk falls back to off", () => {
    assert.deepEqual(M.parseState("{"), { enabled: false, target: "", prev: "" });
    assert.deepEqual(M.parseState('{"enabled":1,"target":5,"prev":"a"}'), { enabled: false, target: "", prev: "a" });
    assert.deepEqual(M.parseState('{"enabled":true,"target":"a","prev":"sell_mic_source"}'), { enabled: true, target: "a", prev: "" });
});

test("our helper streams are internal ones: no app list and no microphone-in-use mark shows them", () => {
    const c = M.conf("alsa_input.x");
    for (const n of [M.CAPTURE, M.FAR]) assert.ok(c.includes('node.name = "' + n + '" media.class = "Stream/Input/Audio/Internal"'), n);
    assert.ok(c.includes('node.name = "' + M.FAR_OUT + '" media.class = "Stream/Output/Audio/Internal"'));
    const u = P.usage([{ active: true, source: { cls: "Audio/Source" }, target: { cls: "Stream/Input/Audio/Internal", props: { "node.name": M.CAPTURE } } }], []);
    assert.deepEqual(u.mic, []);
});

test("the microphone test plays only what was really recorded, and reports a failure (audit 12 R1#13)", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mic-")), wav = path.join(dir, "t.wav");
    const run = (rec, play) => {
        fs.writeFileSync(path.join(dir, "pw-record"), "#!/bin/bash\n" + rec, { mode: 0o755 });
        fs.writeFileSync(path.join(dir, "pw-play"), "#!/bin/bash\n" + play, { mode: 0o755 });
        const r = spawnSync("sh", ["-c", M.TEST_SH, "sh", wav, "mic", "1"], { encoding: "utf8", env: { ...process.env, PATH: dir + ":" + process.env.PATH } });
        return [r.stdout.trim(), r.status, fs.existsSync(wav)];
    };
    const good = 'for a; do f=$a; done; head -c 4000 /dev/zero > "$f"; trap "exit 0" INT; sleep 9 & wait';
    try {
        assert.deepEqual(run(good, "exit 0"), ["play", 0, false]);
        assert.deepEqual(run("exit 1", "exit 0"), ["", 3, false]);
        assert.deepEqual(run('for a; do f=$a; done; : > "$f"; sleep 9', "exit 0"), ["", 3, false]);
        assert.deepEqual(run(good, "exit 1"), ["play", 4, false]);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
