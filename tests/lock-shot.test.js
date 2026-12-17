"use strict";
// 6.89: the lock screen's background = a blurred screenshot of each screen, taken just before it locks
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
const LK = require("../lib/lock.js");

test("shotFile: one file per screen and lock; odd output names made safe", () => {
    assert.equal(LK.shotFile("/run/u/sell-lockshot", 12, "DP-1"), "/run/u/sell-lockshot-12-DP-1.ppm");
    assert.equal(LK.shotFile("/b", 3, "../x y"), "/b-3-.._x_y.ppm");
    assert.equal(LK.shotFile("/b", 3, ""), "");
    assert.equal(LK.shotFile("", 3, "DP-1"), "");
    assert.equal(LK.shotFile("/b", 0, "DP-1"), "", "no shot taken");
});

test("shotArgv: every screen at half size, in parallel; the last lock's shots removed first", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "lockshot-"));
    try {
        // a fake grim: writes "<scale> <type> <output>" to the file
        fs.writeFileSync(path.join(d, "grim"), '#!/bin/sh\nwhile [ $# -gt 1 ]; do case "$1" in -s) s=$2; shift 2;; -t) t=$2; shift 2;; -o) o=$2; shift 2;; *) shift;; esac; done\necho "$s $t $o" > "$1"\n', { mode: 0o755 });
        const base = path.join(d, "sell-lockshot");
        fs.writeFileSync(base + "-1-DP-1.ppm", "old");
        const argv = LK.shotArgv(base, 2, ["DP-1", "HDMI-A-1"]);
        const r = spawnSync(argv[0], argv.slice(1), { env: Object.assign({}, process.env, { PATH: d + ":" + process.env.PATH }) });
        assert.equal(r.status, 0);
        assert.ok(!fs.existsSync(base + "-1-DP-1.ppm"), "the old shot is gone");
        assert.equal(fs.readFileSync(LK.shotFile(base, 2, "DP-1"), "utf8"), "0.5 ppm DP-1\n");
        assert.equal(fs.readFileSync(LK.shotFile(base, 2, "HDMI-A-1"), "utf8"), "0.5 ppm HDMI-A-1\n");
        assert.equal((fs.statSync(LK.shotFile(base, 2, "DP-1")).mode & 0o077), 0, "only the user reads what was on screen");
        const rm = LK.shotCleanArgv(base);
        spawnSync(rm[0], rm.slice(1));
        assert.deepEqual(fs.readdirSync(d).filter(f => f.startsWith("sell-lockshot")), []);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
