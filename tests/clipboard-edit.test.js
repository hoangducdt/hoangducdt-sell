"use strict";
// Clipboard (6.123.1): a text entry is edited in the launcher; cliphist cannot change an entry in place,
// so the new text is stored (it becomes the newest) and then the old entry deleted; a pin keeps its place.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
const C = require("../lib/clipboard.js");

test("editSaveCmd stores the new text first, then deletes the old entry (both passed as arguments)", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "clipedit-"));
    try {
        fs.writeFileSync(path.join(d, "cliphist"), '#!/bin/sh\necho "$1:$(cat)" >> "$(dirname "$0")/log"\n', { mode: 0o755 });
        const text = "new $(touch pwned) `x` \"q\"\nline 2";
        const line = "12\told preview; rm -rf /";
        const argv = C.editSaveCmd(line, text);
        assert.equal(argv[0], "sh");
        assert.ok(!argv[2].includes(text) && !argv[2].includes(line), "text and line are never in the script");
        const r = spawnSync(argv[0], argv.slice(1), { cwd: d, env: Object.assign({}, process.env, { PATH: d + ":" + process.env.PATH }) });
        assert.equal(r.status, 0);
        assert.equal(fs.readFileSync(path.join(d, "log"), "utf8"), "store:" + text + "\ndelete:" + line + "\n");
        assert.ok(!fs.existsSync(path.join(d, "pwned")));
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("editSaveCmd does not delete the old entry when storing fails", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "clipedit-"));
    try {
        fs.writeFileSync(path.join(d, "cliphist"), '#!/bin/sh\necho "$1" >> "$(dirname "$0")/log"; [ "$1" != store ]\n', { mode: 0o755 });
        const argv = C.editSaveCmd("1\ta", "b");
        spawnSync(argv[0], argv.slice(1), { env: Object.assign({}, process.env, { PATH: d + ":" + process.env.PATH }) });
        assert.equal(fs.readFileSync(path.join(d, "log"), "utf8"), "store\n");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("replacePin keeps the pin's place; empty / unchanged keeps the list; a pin already there is merged", () => {
    const p = [{ text: "a", at: 1 }, { text: "b", at: 2 }, { text: "c", at: 3 }];
    assert.deepEqual(C.replacePin(p, "b", "B"), [{ text: "a", at: 1 }, { text: "B", at: 2 }, { text: "c", at: 3 }]);
    assert.deepEqual(C.replacePin(p, "b", ""), p);
    assert.deepEqual(C.replacePin(p, "b", "b"), p);
    assert.deepEqual(C.replacePin(p, "x", "y"), p, "an unknown pin changes nothing");
    assert.deepEqual(C.replacePin(p, "b", "c"), [{ text: "a", at: 1 }, { text: "c", at: 2 }]);
});

test("editable: text only, not cut off by the launcher's decode limit", () => {
    assert.equal(C.EDIT_MAX, 20000);
    assert.equal(C.editable("hello"), true);
    assert.equal(C.editable(""), false);
    assert.equal(C.editable("x".repeat(20000)), false, "as long as the limit: maybe cut");
    assert.equal(C.editable("x".repeat(19999)), true);
    assert.equal(C.editable(null), false);
});
