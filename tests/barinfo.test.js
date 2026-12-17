const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../lib/barinfo.js");

test("split: first line is the title, the rest the body", () => {
    assert.deepEqual(B.split("Unit lỗi:\n a.service \n\nb.service"), { title: "Unit lỗi:", body: "a.service\nb.service" });
    assert.deepEqual(B.split("one line"), { title: "one line", body: "" });
    assert.deepEqual(B.split(""), { title: "", body: "" });
    assert.deepEqual(B.split(undefined), { title: "", body: "" });
});

test("rows: cleaned, progress clamped, unknown level is ok", () => {
    assert.deepEqual(B.rows([{ label: "5 giờ", value: "79 %", progress: 0.79, level: "warn" }, null, {}, { label: "x", progress: 3, level: "bad" }]), [
        { label: "5 giờ", value: "79 %", progress: 0.79, level: "warn", note: "" },
        { label: "x", value: "", progress: 1, level: "ok", note: "" },
    ]);
    assert.equal(B.rows([{ label: "a" }])[0].progress, -1);
    assert.equal(B.rows([{ label: "a", progress: -0.5 }])[0].progress, -1);
    assert.deepEqual(B.rows("nope"), []);
});

test("hasContent", () => {
    assert.equal(B.hasContent("", " ", []), false);
    assert.equal(B.hasContent("", "", [{ label: "a" }]), true);
    assert.equal(B.hasContent("t", "", null), true);
});
