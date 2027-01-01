const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../lib/audioports.js");

const J = JSON.stringify([
    { name: "alsa_output.pci.analog", description: "Built-in Audio", active_port: "analog-output-speaker",
      ports: [{ name: "analog-output-speaker", description: "Speakers", availability: "availability unknown" },
              { name: "analog-output-headphones", description: "Headphones", availability: "not available" },
              { name: "analog-output-lineout", description: "Line Out", availability: "available" }] },
    { name: "alsa_output.hdmi", description: "HDMI", active_port: "hdmi-output-0", ports: [{ name: "hdmi-output-0", description: "HDMI", availability: "available" }] }
]);

test("outputs: only outputs with a real choice (2+ ports that can be used); unplugged ports left out", () => {
    const o = P.outputs(J);
    assert.equal(o.length, 1);
    assert.equal(o[0].sink, "alsa_output.pci.analog");
    assert.equal(o[0].active, "analog-output-speaker");
    assert.deepEqual(o[0].ports.map(p => p.name), ["analog-output-speaker", "analog-output-lineout"]);
    assert.equal(o[0].ports[0].label, "Speakers");
});

test("outputs: broken / empty input → none", () => {
    assert.deepEqual(P.outputs(""), []);
    assert.deepEqual(P.outputs("not json"), []);
    assert.deepEqual(P.outputs("{}"), []);
});

test("setArgv: pactl set-sink-port", () => {
    assert.deepEqual(P.setArgv("s", "p"), ["pactl", "set-sink-port", "s", "p"]);
});

const SINKS = JSON.stringify([
    { index: 52, name: "spdif", description: "Digital (S/PDIF)" },
    { index: 60, name: "hdmi", description: "HDMI" }
]);
const INPUTS = JSON.stringify([
    { index: 1816, sink: 52, properties: { "object.id": "92", "application.name": "mpv" } },
    { index: 1900, sink: 60, properties: { "object.id": "97" } }
]);

test("routes: Pipewire node id → sink-input index + current sink name", () => {
    const r = P.routes(SINKS, INPUTS);
    assert.deepEqual(r["92"], { input: 1816, sink: "spdif" });
    assert.deepEqual(r["97"], { input: 1900, sink: "hdmi" });
    assert.deepEqual(P.routes("", "x"), {});
});

test("sinks: name + label, only when there is a choice (2+)", () => {
    assert.deepEqual(P.sinks(SINKS), [{ name: "spdif", label: "Digital (S/PDIF)", serial: "" }, { name: "hdmi", label: "HDMI", serial: "" }]);
    assert.deepEqual(P.sinks(JSON.stringify([{ index: 1, name: "a" }])), []);
    assert.deepEqual(P.sinks("bad"), []);
});

test("moveArgv: pactl move-sink-input", () => {
    assert.deepEqual(P.moveArgv(1816, "hdmi"), ["pactl", "move-sink-input", "1816", "hdmi"]);
});

test("edge: pactl list commands distinguish sinks from sink inputs", () => {
    assert.deepEqual(P.listArgv(), ["pactl", "-f", "json", "list", "sinks"]);
    assert.deepEqual(P.inputsArgv(), ["pactl", "-f", "json", "list", "sink-inputs"]);
});

test("edge: unnamed ports drop out and missing descriptions use names", () => {
    const ports = [null, {}, { name: "a" }, { name: "b" }];
    assert.deepEqual(P.outputs(JSON.stringify([{}, { name: "usb", ports }])), [
        { sink: "usb", label: "usb", active: "", ports: [{ name: "a", label: "a" }, { name: "b", label: "b" }] }
    ]);
});

test("outputs: null / non-object entries are skipped", () => {
    assert.deepEqual(require("../lib/audioports.js").outputs("[null, 3]"), []);
});

test("parseChannels: reads percent or raw value and clamps to 0..150", () => {
    const ch = P.parseChannels({
        "front-left": { value: 65536, value_percent: "100%" },
        "front-right": { value: 98304, value_percent: "180%" },
        "rear-left": { value: 32768 }
    });
    assert.deepEqual(ch.map(c => [c.name, c.pct]), [["front-left", 100], ["front-right", 150], ["rear-left", 50]]);
    assert.deepEqual(P.parseChannels(null), []);
});

test("sinkDetails + setSinkVolumeArgv + setSinkFormatsArgv", () => {
    const raw = JSON.stringify([{
        index: 41,
        name: "alsa_output.pci.hdmi-stereo",
        description: "HDMI Audio",
        monitor_source: "alsa_output.pci.hdmi-stereo.monitor",
        mute: false,
        volume: { "front-left": { value_percent: "90%" }, "front-right": { value_percent: "85%" } },
        formats: [{ pcm: {} }, { "ac3-iec61937": {} }]
    }]);
    const list = P.sinkDetails(raw);
    assert.equal(list.length, 1);
    assert.equal(list[0].digital, true);
    assert.deepEqual(list[0].formats, ["pcm", "ac3-iec61937"]);
    assert.deepEqual(P.setSinkVolumeArgv("alsa_output.pci.hdmi-stereo", [90, 85]), ["pactl", "set-sink-volume", "alsa_output.pci.hdmi-stereo", "90%", "85%"]);
    assert.deepEqual(P.setSinkFormatsArgv(41, ["ac3-iec61937", "dts-iec61937", "bogus"]).slice(3), ["sh", "41", "pcm; ac3-iec61937; dts-iec61937"]);
});

test("inputPorts + sourceDetails + setSourcePortArgv", () => {
    const raw = JSON.stringify([
        {
            index: 10,
            name: "alsa_input.pci.analog",
            description: "Built-in Mic",
            active_port: "analog-input-mic",
            ports: [
                { name: "analog-input-mic", description: "Rear Mic", availability: "available" },
                { name: "analog-input-front", description: "Front Mic", availability: "available" },
                { name: "analog-input-line", description: "Line In", availability: "not available" }
            ],
            volume: { "front-left": { value_percent: "110%" } }
        },
        {
            index: 11,
            name: "alsa_output.pci.analog.monitor",
            description: "Monitor of Built-in Audio",
            monitor_of_sink: 40,
            ports: [{ name: "a" }, { name: "b" }],
            volume: { "front-left": { value_percent: "100%" } }
        }
    ]);
    const ports = P.inputPorts(raw);
    assert.equal(ports.length, 1);
    assert.deepEqual(ports[0].ports.map(p => p.name), ["analog-input-mic", "analog-input-front"]);
    const det = P.sourceDetails(raw);
    assert.equal(det.length, 2);
    assert.equal(det[0].isMonitor, false);
    assert.equal(det[1].isMonitor, true);
    assert.deepEqual(P.setSourcePortArgv("alsa_input.pci.analog", "analog-input-front"), ["pactl", "set-source-port", "alsa_input.pci.analog", "analog-input-front"]);
});

test("recordings: lists real recording streams and skips internal peak meters", () => {
    const sources = JSON.stringify([
        { index: 10, name: "mic1", description: "USB Mic" },
        { index: 11, name: "out1.monitor", description: "Monitor of Speakers", monitor_of_sink: 1 }
    ]);
    const outputs = JSON.stringify([
        { index: 70, source: 10, mute: false, volume: { "front-left": { value_percent: "120%" }, "front-right": { value_percent: "100%" } }, properties: { "application.name": "OBS", "media.name": "Mic/Aux", "object.id": "300" } },
        { index: 71, source: 11, mute: false, volume: {}, properties: { "application.name": "sell-meter", "media.name": "Peak detect", "application.process.binary": "parec" } },
        { index: 72, source: 11, mute: false, volume: {}, properties: { "application.name": "Volume", "application.process.binary": "/usr/bin/pavucontrol" } }
    ]);
    const recs = P.recordings(sources, outputs);
    assert.equal(recs.length, 1);
    assert.equal(recs[0].name, "OBS");
    assert.equal(recs[0].source, "mic1");
    assert.equal(recs[0].volume, 120);
    assert.deepEqual(P.moveSourceOutputArgv(70, "out1.monitor"), ["pactl", "move-source-output", "70", "out1.monitor"]);
    assert.deepEqual(P.setSourceOutputVolumeArgv(70, [120, 100]), ["pactl", "set-source-output-volume", "70", "120%", "100%"]);
    assert.deepEqual(P.setSourceOutputMuteArgv(70, true), ["pactl", "set-source-output-mute", "70", "1"]);
});

test("cards + setCardProfileArgv + setLatencyOffsetArgv", () => {
    const raw = JSON.stringify([{
        index: 5,
        name: "bluez_card.AA_BB",
        active_profile: "a2dp-sink",
        properties: { "device.description": "Sony WH-1000XM5" },
        profiles: {
            "a2dp-sink": { description: "High Fidelity Playback (A2DP)", priority: 40, available: true },
            "headset-head-unit": { description: "Handsfree (HFP)", priority: 20, available: true },
            "off": { description: "Off", priority: 0, available: true }
        },
        ports: {
            "headphone-output": { description: "Headphone", latency_offset: "50000 usec", availability: "available" },
            "line-output": { description: "Line Out", latency_offset: "-25000 usec", availability: "available" },
            "unused-port": { description: "Unused", latency_offset: "0 usec", availability: "not available" }
        }
    }]);
    const list = P.cards(raw);
    assert.equal(list.length, 1);
    assert.equal(list[0].label, "Sony WH-1000XM5");
    assert.equal(list[0].profiles[0].name, "a2dp-sink");
    assert.equal(list[0].ports.length, 2);
    assert.equal(list[0].ports[0].latencyMs, 50);
    assert.equal(list[0].ports[1].latencyMs, -25);
    assert.deepEqual(P.setCardProfileArgv("bluez_card.AA_BB", "headset-head-unit"), ["pactl", "set-card-profile", "bluez_card.AA_BB", "headset-head-unit"]);
    assert.deepEqual(P.setLatencyOffsetArgv("bluez_card.AA_BB", "headphone-output", 125), ["pactl", "set-port-latency-offset", "bluez_card.AA_BB", "headphone-output", "125000"]);
    assert.deepEqual(P.setLatencyOffsetArgv("bluez_card.AA_BB", "headphone-output", 9999), ["pactl", "set-port-latency-offset", "bluez_card.AA_BB", "headphone-output", "500000"]);
});

test("parseSnapshot splits all five pactl json sections", () => {
    const snap = P.parseSnapshot('#sinks\n[{"index":1}]\n#sources\n[{"index":2}]\n#inputs\n[]\n#outputs\n[{"index":4}]\n#cards\n[{"index":5}]\n');
    assert.equal(snap.sinks, '[{"index":1}]');
    assert.equal(snap.sources, '[{"index":2}]');
    assert.equal(snap.inputs, "[]");
    assert.equal(snap.outputs, '[{"index":4}]');
    assert.equal(snap.cards, '[{"index":5}]');
});

test("A2: command queue coalesces same-key slider updates and never drops final value", () => {
    const q = P.createQueue();
    P.enqueueCmd(q, "sink:a", ["pactl", "set-sink-volume", "a", "50%"]);
    P.enqueueCmd(q, "sink:a", ["pactl", "set-sink-volume", "a", "80%"]);
    P.enqueueCmd(q, "lat:c:p", ["pactl", "set-port-latency-offset", "c", "p", "10000"]);
    assert.deepEqual(P.nextCmd(q), ["pactl", "set-sink-volume", "a", "80%"]);
    assert.deepEqual(P.nextCmd(q), ["pactl", "set-port-latency-offset", "c", "p", "10000"]);
    assert.equal(P.nextCmd(q), null);
});

test("a stream that asked for one device is pinned to the new one, and one slider keeps the balance", () => {
    assert.deepEqual(P.moveSourceOutputArgv(7, "mic", "54", "57").slice(3), ["sh", "move-source-output", "7", "mic", "54", "57"]);
    assert.deepEqual(P.moveSourceOutputArgv(7, "mic", "", "57"), ["pactl", "move-source-output", "7", "mic"]);
    assert.deepEqual(P.moveArgv(7, "loa", "62", "50").slice(3), ["sh", "move-sink-input", "7", "loa", "62", "50"]);
    const sources = JSON.stringify([{ index: 10, name: "mic", properties: { "object.serial": "57" } }]);
    const [rec] = P.recordings(sources, JSON.stringify([{ index: 7, source: 10, volume: {}, properties: { "application.name": "A", "object.id": "54", "target.object": "loa" } }]));
    assert.equal(rec.pin, "54");
    assert.equal(P.sourceDetails(sources)[0].serial, "57");
    assert.deepEqual(P.balanced([{ pct: 50 }, { pct: 100 }], 80), [40, 80]);
    assert.deepEqual(P.balanced([], 80), [80]);
});

test("cards: a port outside the active profile has no latency to set", () => {
    const ports = { a: { description: "HDMI 1", profiles: ["one"] }, b: { description: "HDMI 2", profiles: ["two"] } };
    assert.deepEqual(P.cards(JSON.stringify([{ index: 1, name: "c", active_profile: "one", ports }]))[0].ports.map(p => p.name), ["a"]);
});

test("a digital format is known by its name when the sound server adds its rates", () => {
    const sinks = JSON.stringify([{ index: 1, name: "spdif", formats: ["pcm", "ac3-iec61937, format.rate = \"{ \\\"min\\\": 32000 }\""] }]);
    assert.deepEqual(P.sinkDetails(sinks)[0].formats, ["pcm", "ac3-iec61937"]);
});

test("each output device can be muted, and its one slider shows the loudest channel", () => {
    assert.deepEqual(P.setSinkMuteArgv("alsa_output.usb", true), ["pactl", "set-sink-mute", "alsa_output.usb", "1"]);
    assert.deepEqual(P.setSinkMuteArgv("alsa_output.usb", false), ["pactl", "set-sink-mute", "alsa_output.usb", "0"]);
    assert.equal(P.loudestPct([{ pct: 40 }, { pct: 90 }]), 90);
    assert.equal(P.loudestPct([]), 0);
    assert.deepEqual(P.setSinkVolumeArgv("s", P.balanced([{ pct: 40 }, { pct: 80 }], 60)), ["pactl", "set-sink-volume", "s", "30%", "60%"]);
});

test("the page refreshes on its own when a recording starts or a card is plugged in", () => {
    assert.deepEqual(P.subscribeArgv(), ["pactl", "subscribe"]);
    for (const line of ["Event 'new' on source-output #91", "Event 'remove' on card #3", "Event 'new' on card #4", "Event 'change' on sink #5", "Event 'change' on source #2", "Event 'change' on server #-1", "Event 'remove' on sink-input #7"])
        assert.ok(P.isAudioEvent(line), line);
    for (const line of ["Event 'change' on client #12", "Event 'new' on module #30", "", "garbage", "Event 'new' on sinking #1"])
        assert.ok(!P.isAudioEvent(line), line);
});

test("system sounds: the stored volume is read as a slider percent and written back for every channel", () => {
    const state = "[stream-properties]\nOutput/Audio:application.name:Firefox={\"channelMap\":[\"FL\", \"FR\"], \"mute\":false, \"volume\":1.000000, \"channelVolumes\":[1.0, 1.0]}\nOutput/Audio:media.role:Notification={\"channelMap\":[\"FL\", \"FR\"], \"mute\":true, \"volume\":0.125000, \"channelVolumes\":[0.125, 0.125]}\n";
    assert.deepEqual(P.parseEventSound(state), { pct: 50, mute: true, channels: ["FL", "FR"] });
    assert.deepEqual(P.parseEventSound("[stream-properties]\n"), { pct: 100, mute: false, channels: ["MONO"] });
    assert.deepEqual(P.parseEventSound("Output/Audio:media.role:Notification={broken"), { pct: 100, mute: false, channels: ["MONO"] });
    assert.deepEqual(P.eventSoundArgv("/s"), ["cat", "/s/wireplumber/stream-properties"]);
    const argv = P.setEventSoundArgv(50, false, ["FL", "FR"]);
    assert.deepEqual(argv.slice(0, 5), ["pw-metadata", "-n", "route-settings", "0", "restore.stream.Output/Audio.media.role:Notification"]);
    assert.equal(argv[6], "Spa:String:JSON");
    assert.deepEqual(JSON.parse(argv[5]), { volume: 0.125, mute: false, channels: ["FL", "FR"], volumes: [0.125, 0.125] });
    assert.equal(JSON.parse(P.setEventSoundArgv(200, true, [])[5]).volume, 3.375);
    assert.deepEqual(JSON.parse(P.setEventSoundArgv(-5, true, [])[5]).volumes, [0]);
});

test("a program that records with parec, or borrows the level meter's name, is listed", () => {
    const rec = p => P.recordings("[]", JSON.stringify([{ index: 1, source: 1, volume: {}, properties: p }])).length;
    assert.equal(rec({ "application.name": "parec", "application.process.binary": "parec", "media.name": "record" }), 1);
    assert.equal(rec({ "application.name": "Spy", "application.process.binary": "spy", "media.name": "Peak detect" }), 1);
    assert.equal(rec({ "application.name": "sell-meter", "application.process.binary": "spy" }), 1);
    for (const bin of ["parec", "pacat", "/usr/bin/pacat"]) assert.equal(rec({ "application.name": "sell-meter", "application.process.binary": bin, "media.name": "Peak detect" }), 0, bin);
    assert.equal(rec({ "application.name": "pacat", "application.process.binary": "pacat", "media.name": "Peak detect" }), 1);
});
