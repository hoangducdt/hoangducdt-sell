const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const { clock } = require("../lib/clocktext.js");

test("clock: a time of day in one spelling, anything else is refused", () => {
    assert.equal(clock("7:05"), "07:05");
    assert.equal(clock(" 23:59 "), "23:59");
    for (const s of ["25:90", "24:00", "12:60", "7:5", "", null, "1:234", "-1:00", "a"]) assert.equal(clock(s), "", String(s));
});

test("clock: a time saved wrongly by an older version gives the usual one, so the night light keeps its schedule", () => {
    assert.equal(clock("25:90", "19:00"), "19:00");
    assert.equal(clock(undefined, "06:30"), "06:30");
    assert.equal(clock("6:15", "06:30"), "06:15");
    const qml = fs.readFileSync(path.join(__dirname, "../services/NightLight.qml"), "utf8");
    for (const k of ["sunset", "sunrise"]) assert.ok(qml.includes('T.clock(Config.get("nightLight.' + k + '")'), k);
});

test("Settings: no page takes a time by its shape alone", () => {
    const dir = path.join(__dirname, "../modules/settings/pages");
    for (const f of fs.readdirSync(dir)) assert.ok(!fs.readFileSync(path.join(dir, f), "utf8").includes("\\d{1,2}:\\d{2}"), f);
});
