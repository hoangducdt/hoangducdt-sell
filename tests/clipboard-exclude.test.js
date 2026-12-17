"use strict";
// 6.26: nothing copied while an excluded app (a password manager by default) has the focus is stored:
// the shell keeps a flag file while such an app is focused, the store watcher skips while it exists.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
const C = require("../lib/clipboard.js");

test("the store watcher skips while the flag file exists, stores again once it is gone", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "clipx-"));
    try {
        fs.writeFileSync(path.join(d, "cliphist"), '#!/bin/sh\necho "$1:$(cat)" >> "$(dirname "$0")/stored"\n', { mode: 0o755 });
        const flag = path.join(d, "clip-skip");
        const argv = C.watchCmd("text", flag);
        assert.deepEqual(argv.slice(0, 4), ["wl-paste", "--type", "text", "--watch"]);
        const cmd = argv.slice(4);
        const run = input => spawnSync(cmd[0], cmd.slice(1), { input, env: Object.assign({}, process.env, { PATH: d + ":" + process.env.PATH }) });
        run("a");
        fs.writeFileSync(flag, "");
        run("secret");
        fs.rmSync(flag);
        run("b");
        assert.equal(fs.readFileSync(path.join(d, "stored"), "utf8"), "store:a\nstore:b\n");
        // without a flag path (old callers) it stores as before
        const plain = C.watchCmd("text").slice(4);
        spawnSync(plain[0], plain.slice(1), { input: "c", env: Object.assign({}, process.env, { PATH: d + ":" + process.env.PATH }) });
        assert.match(fs.readFileSync(path.join(d, "stored"), "utf8"), /store:c\n$/);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("excluded: app id against the list (globs, any case); nothing focused or no list → not excluded", () => {
    const list = C.DEFAULT_EXCLUDE;
    assert.ok(list.length > 0);
    assert.ok(C.excluded("org.keepassxc.KeePassXC", list));
    assert.ok(C.excluded("Bitwarden", list));
    assert.ok(C.excluded("1password", list));
    assert.ok(!C.excluded("kitty", list));
    assert.ok(!C.excluded("", list));
    assert.ok(!C.excluded("org.keepassxc.KeePassXC", []));
    assert.ok(C.excluded("my.app", ["my.*"]));
    assert.ok(!C.excluded("my.app", "my.*"), "not a list → nothing");
});

test("excludeList: parse the settings text (comma separated) and keep it clean", () => {
    assert.deepEqual(C.excludeList(" a, b ,,a, c*"), ["a", "b", "c*"]);
    assert.deepEqual(C.excludeList(""), []);
});

test("the default list in lib/defaults.js is the library's", () => {
    assert.deepStrictEqual(require("../lib/defaults.js").DEFAULTS.clipboard.excludeApps, C.DEFAULT_EXCLUDE);
});
