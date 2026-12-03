const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../lib/recordings.js");

test("recordings: find -printf '%T@\\t%s\\t%p\\0' → newest first, video files only, at most `max`; junk skipped", () => {
    const text = "1700000000.5\t1048576\t/v/Recordings/rec-a.mp4\0" +
                 "1700000100.0\t10\t/v/Recordings/notes.txt\0" +
                 "1700000200.25\t2048\t/v/Recordings/rec b\tx.mkv\0" +
                 "garbage\0" + "1700000050\t5\t/v/Recordings/c.webm\0";
    const l = R.parse(text, 2);
    assert.deepEqual(l.map(x => x.name), ["rec b\tx.mkv", "c.webm"]);
    assert.equal(l[0].path, "/v/Recordings/rec b\tx.mkv");
    assert.equal(l[0].time, 1700000200250);
    assert.equal(l[0].size, 2048);
    assert.equal(R.parse(text, 10).length, 3);
    assert.deepEqual(R.parse("", 5), []);
});

test("recordings: the listing command keeps the folder an argument (no shell text)", () => {
    const a = R.listArgv("/home/u/Videos/Recordings");
    assert.equal(a[0], "find");
    assert.ok(a.includes("/home/u/Videos/Recordings"));
    assert.ok(!a.some(x => /[;|&$`]/.test(x) && x !== "%T@\\t%s\\t%p\\0"));
});
