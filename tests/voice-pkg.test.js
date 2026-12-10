// audit 6 R3#L2: pw-record is in pipewire-audio (Arch), not pipewire — the hint named the wrong package.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("Voice: the missing pw-record hint names pipewire-audio", () => {
    const s = fs.readFileSync(path.join(__dirname, "../services/Voice.qml"), "utf8");
    assert.match(s, /Thiếu pw-record \(gói pipewire-audio\)/);
    assert.doesNotMatch(s, /gói pipewire\)/);
});
