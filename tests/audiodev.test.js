const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("../lib/audiodev.js");

test("audiodev: next / previous output in the list, wrapping; unknown current → the first", () => {
    const l = ["a", "b", "c"];
    assert.equal(D.nextOutput(l, "a", 1), "b");
    assert.equal(D.nextOutput(l, "c", 1), "a");
    assert.equal(D.nextOutput(l, "a", -1), "c");
    assert.equal(D.nextOutput(l, "zzz", 1), "a");
    assert.equal(D.nextOutput(["a"], "a", 1), "");     // nothing else to switch to
    assert.equal(D.nextOutput([], "", 1), "");
});

test("audiodev: the output label — description, else nickname, else node name", () => {
    assert.equal(D.label({ description: "Razer Kraken", nickname: "K", name: "alsa_output.x" }), "Razer Kraken");
    assert.equal(D.label({ nickname: "K", name: "alsa_output.x" }), "K");
    assert.equal(D.label({ name: "alsa_output.x" }), "alsa_output.x");
    assert.equal(D.label(null), "");
});

test("audiodev: OSD on an output change only once armed, for a real new name", () => {
    assert.equal(D.outputChanged(true, "A", "B"), true);
    assert.equal(D.outputChanged(false, "A", "B"), false);     // startup
    assert.equal(D.outputChanged(true, "A", "A"), false);
    assert.equal(D.outputChanged(true, "A", ""), false);       // sink gone for a moment
});

const CARDS = JSON.stringify([
    { index: 83, name: "alsa_card.usb-Razer", active_profile: "output:analog-stereo+input:analog-stereo", profiles: {
        "off": { description: "Off", sinks: 0, sources: 0, available: true },
        "output:analog-stereo+input:analog-stereo": { description: "Analog Stereo Duplex", sinks: 1, sources: 1, available: true },
        "output:analog-stereo": { description: "Analog Stereo Output", sinks: 1, sources: 0, available: true },
        "input:analog-stereo": { description: "Analog Stereo Input", sinks: 0, sources: 1, available: true },
        "output:iec958-stereo": { description: "Digital Stereo Output", sinks: 1, sources: 0, available: false } } },
    { index: 90, name: "bluez_card.AA_BB", active_profile: "a2dp-sink", profiles: {
        "a2dp-sink": { description: "High Fidelity Playback (A2DP Sink)", sinks: 1, sources: 0, available: true },
        "headset-head-unit": { description: "Headset Head Unit (HSP/HFP)", sinks: 1, sources: 1, available: true } } }
]);

test("audiodev: cards from pactl's JSON; junk → []", () => {
    const c = D.parseCards(CARDS);
    assert.equal(c.length, 2);
    assert.equal(c[1].name, "bluez_card.AA_BB");
    assert.equal(c[1].active, "a2dp-sink");
    assert.deepEqual(c[1].profiles.map(p => p.name), ["a2dp-sink", "headset-head-unit"]);
    assert.deepEqual(D.parseCards("not json"), []);
    assert.deepEqual(D.parseCards("{}"), []);
});

test("audiodev: a device's choosable profiles — its card (device.id), available, not off, same direction", () => {
    const c = D.parseCards(CARDS);
    const out = D.profilesFor(c, "83", true);
    assert.equal(out.card, "alsa_card.usb-Razer");
    assert.equal(out.active, "output:analog-stereo+input:analog-stereo");
    assert.deepEqual(out.list.map(p => p.name), ["output:analog-stereo+input:analog-stereo", "output:analog-stereo"]);
    assert.deepEqual(D.profilesFor(c, 83, false).list.map(p => p.name), ["output:analog-stereo+input:analog-stereo", "input:analog-stereo"]);
    assert.deepEqual(D.profilesFor(c, 90, true).list.map(p => p.label), ["High Fidelity Playback (A2DP Sink)", "Headset Head Unit (HSP/HFP)"]);
    assert.deepEqual(D.profilesFor(c, 90, false).list, []);   // one profile only: nothing to choose
    assert.deepEqual(D.profilesFor(c, 7, true).list, []);     // no such card
});

test("audiodev: profile switch is argv (card and profile as arguments)", () => {
    assert.deepEqual(D.setProfileArgv("bluez_card.AA_BB", "headset-head-unit"), ["pactl", "set-card-profile", "bluez_card.AA_BB", "headset-head-unit"]);
    assert.deepEqual(D.CARDS_ARGV, ["pactl", "-f", "json", "list", "cards"]);
});

// 6.102.1: the A2DP codec of a Bluetooth card (pipewire-pulse messages on /card/<card>/bluez)
const AD = require("../lib/audiodev.js");
test("codecArgv: list + current in one call, switch with the codec as a JSON string; only bluez cards", () => {
    const r = AD.codecReadArgv("bluez_card.AA_BB_CC_DD_EE_FF");
    assert.deepEqual(r.slice(0, 2), ["sh", "-c"]);
    assert.deepEqual(r.slice(3), ["sh", "/card/bluez_card.AA_BB_CC_DD_EE_FF/bluez"]);
    assert.deepEqual(AD.codecSetArgv("bluez_card.AA_BB_CC_DD_EE_FF", "ldac"),
        ["pactl", "send-message", "/card/bluez_card.AA_BB_CC_DD_EE_FF/bluez", "switch-codec", '"ldac"']);
    assert.equal(AD.codecReadArgv("alsa_card.pci-0000_08_00.1"), null);
    assert.equal(AD.codecReadArgv("bluez_card.x;rm -rf"), null);
    assert.equal(AD.codecSetArgv("bluez_card.AA", ""), null);
    assert.equal(AD.isBluez("bluez_card.AA_BB"), true);
    assert.equal(AD.isBluez("alsa_card.x"), false);
});

test("parseCodecs: the list (first line) and the codec in use (second line)", () => {
    const t = '[{"name":"sbc","description":"SBC"},{"name":"aac","description":"AAC"},{"name":"ldac","description":"LDAC"}]\n"aac"\n';
    assert.deepEqual(AD.parseCodecs(t), { list: [{ name: "sbc", label: "SBC" }, { name: "aac", label: "AAC" }, { name: "ldac", label: "LDAC" }], current: "aac" });
    assert.deepEqual(AD.parseCodecs('[{"name":"1","description":"SBC"}]\n1\n'), { list: [], current: "1" });   // one codec: nothing to choose
    assert.deepEqual(AD.parseCodecs('junk\nnull'), { list: [], current: "" });
    assert.deepEqual(AD.parseCodecs(""), { list: [], current: "" });
});
