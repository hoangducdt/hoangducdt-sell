// 6.55: choosing the port (speakers / headphones…) of each output, from `pactl -f json list sinks`.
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

// 6.55.1: per-app output — `pactl -f json list sinks` + `list sink-inputs`, matched to the Pipewire node by object.id.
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
    assert.deepEqual(P.sinks(SINKS), [{ name: "spdif", label: "Digital (S/PDIF)" }, { name: "hdmi", label: "HDMI" }]);
    assert.deepEqual(P.sinks(JSON.stringify([{ index: 1, name: "a" }])), []);
    assert.deepEqual(P.sinks("bad"), []);
});

test("moveArgv: pactl move-sink-input", () => {
    assert.deepEqual(P.moveArgv(1816, "hdmi"), ["pactl", "move-sink-input", "1816", "hdmi"]);
});

// audit 10 R1#14: edge cases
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

// audit 10 R1#14 (found by the edge tests): a null entry in pactl's list threw instead of being skipped
test("outputs: null / non-object entries are skipped", () => {
    assert.deepEqual(require("../lib/audioports.js").outputs("[null, 3]"), []);
});
