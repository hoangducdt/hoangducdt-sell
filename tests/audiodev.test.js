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
