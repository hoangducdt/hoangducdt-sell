// 5.39: when cava exits while the visualiser is still wanted (crash, PipeWire restart, killed),
// the last frame must not stay on screen (bars frozen) and cava must come back.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const src = fs.readFileSync(path.join(__dirname, "../services/Cava.qml"), "utf8");

test("Cava.qml: the reader clears the bars when cava exits and starts it again", () => {
    const proc = src.slice(src.indexOf("id: reader"));
    assert.ok(src.includes("id: reader"), "the cava Process has id reader");
    const onExited = /onExited:[^\n]*\{([\s\S]*?)\n\s{8}\}/.exec(proc);
    assert.ok(onExited, "reader handles onExited");
    assert.match(onExited[1], /root\.values = \[\]/, "bars cleared on exit");
    assert.match(onExited[1], /relaunch\.(re)?start\(\)/, "cava started again (after a pause)");
});
