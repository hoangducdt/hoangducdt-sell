const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

test("a dashboard tab is built the first time it is opened, then kept; only the first tab is ready from the start", () => {
    const d = read("modules/dashboard/Dashboard.qml");
    for (const [tab, view] of [[0, "Overview"], [0, "PinStrip"], [1, "MediaTab"], [2, "PerfView"], [3, "WeatherView"], [4, "StorageView"], [5, "JournalView"], [6, "DockerView"]])
        assert.match(d, new RegExp(`TabLoader \\{ shown: win\\.open && win\\.tab === ${tab};[^\\n]*${view} \\{`), view);
    assert.equal(d.match(/win\.tab === 0; seen: true;/g).length, 2);
    const l = read("modules/dashboard/TabLoader.qml");
    assert.match(l, /onShownChanged: if \(shown\) seen = true/);
    assert.match(l, /active: seen/);
});
