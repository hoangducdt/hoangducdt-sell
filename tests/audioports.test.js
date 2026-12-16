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
