const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const B = require("../lib/filebrowser.js");

const VARS = ["QT_FFMPEG_DECODING_HW_DEVICE_TYPES", "QT_FFMPEG_ENCODING_HW_DEVICE_TYPES"];

test("the first click sound in the file manager does not wait for Qt to look for video hardware", () => {
    const head = fs.readFileSync(path.join(__dirname, "../app-files.qml"), "utf8").split("import ")[0].split("\n");
    for (const v of VARS) assert.ok(head.includes("//@ pragma Env " + v + "="), v);
});

test("an app opened from the file manager still finds its video hardware", () => {
    const a = B.unpicked(["sh", "-c", VARS.map(v => 'echo "${' + v + '-none}"').join("; ")]);
    const env = Object.assign({}, process.env, Object.fromEntries(VARS.map(v => [v, ""])));
    assert.equal(spawnSync(a[0], a.slice(1), { encoding: "utf8", env }).stdout, "none\nnone\n");
});

test("every app the file manager starts goes through unpicked", () => {
    const dir = path.join(__dirname, "../modules/apps/files");
    const bad = fs.readdirSync(dir).flatMap(f => fs.readFileSync(path.join(dir, f), "utf8").split("\n").filter(l => /execDetached\(\[/.test(l)).map(l => f + ": " + l.trim()));
    assert.deepEqual(bad, []);
});
