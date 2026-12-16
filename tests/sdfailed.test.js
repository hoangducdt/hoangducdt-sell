// 6.121: failed systemd units (lib/sdfailed.js)
const test = require("node:test");
const assert = require("node:assert/strict");
const F = require("../lib/sdfailed.js");

test("parse: system and user lines, with or without the ● mark; junk skipped", () => {
    const out = "S\tnginx.service loaded failed failed A high performance web server\n" +
        "S\t● backup.timer   loaded failed failed Nightly backup\n" +
        "U\tsyncthing.service loaded failed failed Syncthing\n" +
        "U\t\n" +
        "X\tweird.service loaded failed failed x\n" +
        "S\tnot a unit line\n";
    assert.deepEqual(F.parse(out), [
        { scope: "system", unit: "nginx.service", desc: "A high performance web server" },
        { scope: "system", unit: "backup.timer", desc: "Nightly backup" },
        { scope: "user", unit: "syncthing.service", desc: "Syncthing" }
    ]);
    assert.deepEqual(F.parse(""), []);
    assert.deepEqual(F.parse(null), []);
});

test("CHECK_SH: both scopes, read-only, tab-prefixed", () => {
    assert.match(F.CHECK_SH, /systemctl --failed/);
    assert.match(F.CHECK_SH, /systemctl --user --failed/);
    assert.doesNotMatch(F.CHECK_SH, /restart|reset-failed|start /);
});

test("WATCH_SH: follows only the unit-failed messages, from now", () => {
    assert.match(F.WATCH_SH, /journalctl -f -n0/);
    assert.match(F.WATCH_SH, /MESSAGE_ID=d9b373ed55a64feb8242e02dbe79a49c/);
    assert.match(F.WATCH_SH, /MESSAGE_ID=be02cf6855d2428ba40df7e9d022f03d/);
});

test("tip: a line per unit, the scope named", () => {
    const T = s => s;
    assert.equal(F.tip([{ scope: "system", unit: "a.service", desc: "A" }, { scope: "user", unit: "b.service", desc: "" }], T),
        "a.service — A (hệ thống)\nb.service (người dùng)");
    assert.equal(F.tip([], T), "");
});
