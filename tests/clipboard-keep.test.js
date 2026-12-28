"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
const C = require("../lib/clipboard.js");

test("maxItems: 0 = cliphist's own limit; else 10 – 5000 entries", () => {
    assert.equal(C.maxItems(0), 0);
    assert.equal(C.maxItems(undefined), 0);
    assert.equal(C.maxItems("x"), 0);
    assert.equal(C.maxItems(3), 10);
    assert.equal(C.maxItems(99999), 5000);
    assert.equal(C.maxItems(250.4), 250);
    assert.equal(C.maxItems(-5), 0);
});

function fakeBin() {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "clipk-"));
    fs.writeFileSync(path.join(d, "cliphist"), '#!/bin/sh\nd="$(dirname "$0")"\n'
        + 'case "$*" in *store) echo "$*:$(cat)" >> "$d/stored";; list) printf "7\\tlast one\\n3\\tolder\\n";; decode) read -r l; printf "%s" "${l#*\t}" ;; esac\n', { mode: 0o755 });
    fs.writeFileSync(path.join(d, "wl-copy"), '#!/bin/sh\ncat > "$(dirname "$0")/restored"\n', { mode: 0o755 });
    return d;
}
const env = (d, state) => Object.assign({}, process.env, { PATH: d + ":" + process.env.PATH }, state === undefined ? {} : { CLIPBOARD_STATE: state });

test("watchCmd: the limit goes to cliphist store; none = as before", () => {
    const d = fakeBin();
    try {
        const cmd = C.watchCmd("text", "", 100).slice(4);
        spawnSync(cmd[0], cmd.slice(1), { input: "a", env: env(d, "data") });
        const plain = C.watchCmd("text", "").slice(4);
        spawnSync(plain[0], plain.slice(1), { input: "b", env: env(d, "data") });
        assert.equal(fs.readFileSync(path.join(d, "stored"), "utf8"), "-max-items 100 store:a\nstore:b\n");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("keepCmd: emptied after a stored copy → the newest entry is copied again; never after a secret or an excluded app", () => {
    const d = fakeBin();
    try {
        const mark = path.join(d, "mark"), skip = path.join(d, "skip"), restored = path.join(d, "restored");
        const argv = C.keepCmd(mark, skip);
        assert.deepEqual(argv.slice(0, 2), ["wl-paste", "--watch"]);
        const cmd = argv.slice(2);
        const run = (state, input) => spawnSync(cmd[0], cmd.slice(1), { input: input || "", env: env(d, state) });
        run("nil");
        assert.ok(!fs.existsSync(restored), "nothing copied yet: nothing to restore");
        run("data", "x");
        assert.ok(fs.existsSync(mark));
        run("nil");
        assert.equal(fs.readFileSync(restored, "utf8"), "last one");
        assert.ok(!fs.existsSync(mark), "restored once, not again and again");
        fs.rmSync(restored);
        run("data", "x"); run("sensitive", "hunter2"); run("nil");
        assert.ok(!fs.existsSync(restored), "a password manager clearing its secret gets no old entry back");
        fs.writeFileSync(skip, ""); run("data", "y"); run("nil");
        assert.ok(!fs.existsSync(restored), "an excluded app's copy was never stored: nothing to restore");
        fs.rmSync(skip);
        run("data", "z"); run("clear");
        assert.ok(!fs.existsSync(restored), "an explicit clear stays cleared");
        run(undefined, "old"); run("nil");
        assert.equal(fs.readFileSync(restored, "utf8"), "last one", "no state (old wl-clipboard) = data");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("deleteKey: what a second Delete must hit (6.88 confirm) — a pin by its id (by its text only when it has none), an entry by its id", () => {
    assert.equal(C.deleteKey({ pin: { text: "a" } }), "pin:a");
    const long = "x".repeat(20000);
    assert.equal(C.deleteKey({ pin: { id: "p1", text: long } }), "pin:p1");
    assert.notEqual(C.deleteKey({ pin: { id: "p1", text: long } }), C.deleteKey({ pin: { id: "p2", text: long } }), "two pins with the same text are two different deletes");
    const w = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/launcher/Launcher.qml"), "utf8");
    assert.ok(!/"pin:" \+ \(p\.id \|\| p\.text\)/.test(w), "the launcher asks deleteKey instead of building its own key");
    assert.equal(C.deleteKey({ clip: { id: "12" } }), "clip:12");
    assert.equal(C.deleteKey({ title: "x" }), "");
    assert.equal(C.deleteKey(null), "");
});
