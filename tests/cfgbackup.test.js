"use strict";
// 6.91: config.json kept in versions (state dir, config-backups/): taken every N hours, or by hand /
// by command (qs ipc call config backup); the newest `keep` stay; one restores the whole config.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
const B = require("../lib/cfgbackup.js");

test("fileName / timeOf: config-YYYYMMDD-HHMMSS.json in local time, and back", () => {
    const d = new Date(2026, 11, 16, 9, 5, 7);
    assert.equal(B.fileName(d), "config-20261216-090507.json");
    assert.equal(B.timeOf("config-20261216-090507.json"), d.getTime());
    assert.equal(B.timeOf("/x/y/config-20261216-090507.json"), d.getTime());
    assert.equal(B.timeOf("config-2026.json"), 0);
    assert.equal(B.timeOf("../evil.json"), 0);
});

test("parseList: only backup names, newest first", () => {
    const l = B.parseList("config-20261201-000000.json\nnotes.txt\nconfig-20261216-090507.json\n\nconfig-x.json\n");
    assert.deepEqual(l.map(x => x.file), ["config-20261216-090507.json", "config-20261201-000000.json"]);
    assert.ok(l[0].time > l[1].time);
    assert.deepEqual(B.parseList(""), []);
});

test("every / keep: the allowed choices; due once `every` hours passed since the newest", () => {
    assert.equal(B.every(24), 24);
    assert.equal(B.every(5), 0, "only 0 / 1 / 24 / 168");
    assert.equal(B.every(undefined), 0);
    assert.equal(B.keep(undefined), 10);
    assert.equal(B.keep(1), 3);
    assert.equal(B.keep(1000), 100);
    const h = 3600000;
    assert.equal(B.due(0, 10 * h, 24), true, "never taken: now");
    assert.equal(B.due(5 * h, 10 * h, 24), false);
    assert.equal(B.due(5 * h, 29 * h, 24), true);
    assert.equal(B.due(5 * h, 99 * h, 0), false, "off");
});

test("snapshotArgv: copies (0600), skips a copy equal to the newest, keeps the newest `keep`", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "cfgb-"));
    try {
        const src = path.join(d, "config.json"), dir = path.join(d, "backups");
        const run = (name, keep) => { const a = B.snapshotArgv(src, dir, name, keep); return spawnSync(a[0], a.slice(1), { encoding: "utf8" }); };
        fs.writeFileSync(src, '{"a":1}');
        assert.equal(run("config-20261201-000000.json", 3).stdout.trim(), "config-20261201-000000.json");
        assert.equal(fs.statSync(path.join(dir, "config-20261201-000000.json")).mode & 0o077, 0);
        assert.equal(run("config-20261202-000000.json", 3).stdout.trim(), "same", "nothing changed: no new version");
        for (let i = 2; i <= 6; i++) { fs.writeFileSync(src, '{"a":' + i + "}"); run("config-2026120" + (i + 1) + "-000000.json", 3); }
        assert.deepEqual(fs.readdirSync(dir).sort(), ["config-20261205-000000.json", "config-20261206-000000.json", "config-20261207-000000.json"]);
        assert.equal(fs.readFileSync(path.join(dir, "config-20261207-000000.json"), "utf8"), '{"a":6}');
        fs.rmSync(src);
        assert.notEqual(run("config-20261208-000000.json", 3).status, 0, "no config.json: nothing taken");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("parseBackup: a backup's text → the config object, or null (not JSON / not an object)", () => {
    assert.deepEqual(B.parseBackup('{"bar":{"position":"top"}}'), { bar: { position: "top" } });
    assert.equal(B.parseBackup("[1]"), null);
    assert.equal(B.parseBackup("{oops"), null);
    assert.equal(B.parseBackup(""), null);
});
