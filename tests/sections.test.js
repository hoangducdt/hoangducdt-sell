const test = require("node:test");
const assert = require("node:assert/strict");
const { sections } = require("../lib/sections.js");

test("sections: @@NAME lines split the text; lines before the first are dropped; empty / null → {}", () => {
    assert.deepEqual(sections("junk\n@@A\nyes\n@@LIST\nx\n\ny\n"), { A: "yes", LIST: "x\n\ny\n" });
    assert.deepEqual(sections("@@A\n@@B\nb"), { A: "", B: "b" });
    assert.deepEqual(sections("@@lower\nx"), {});
    assert.deepEqual(sections(""), {});
    assert.deepEqual(sections(null), {});
});
