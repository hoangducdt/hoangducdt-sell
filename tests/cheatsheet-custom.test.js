"use strict";
// Cheatsheet entries of your own (6.130): lines "Group | Keys | What it does" (cheatsheet.custom), shown
// after the binds, each group in the order it first appears; "Keys | What" goes to "Của tôi".
const test = require("node:test");
const assert = require("node:assert");
const B = require("../lib/binds.js");

test("customItems: group | keys | text; no group → Của tôi; junk lines dropped", () => {
    const it = B.customItems(["Vim | :wq | Lưu và thoát", "Ctrl+Shift+T | Mở lại tab", "  ", "chỉ một phần", "| | ", "Vim | dd | Xoá dòng", "Git|  git log --oneline |Lịch sử gọn"]);
    assert.deepEqual(it.map(x => [x.group, x.key, x.text]), [
        ["Vim", ":wq", "Lưu và thoát"], ["Vim", "dd", "Xoá dòng"],
        ["Của tôi", "Ctrl+Shift+T", "Mở lại tab"],
        ["Git", "git log --oneline", "Lịch sử gọn"]]);
    assert.equal(it[0].own, true);
    assert.equal(it[0].custom, true);
});

test("customItems: a text with | inside keeps it; not a list → nothing; bounded", () => {
    assert.deepEqual(B.customItems(["Shell | a | b | c"]).map(x => x.text), ["b | c"]);
    assert.deepEqual(B.customItems(null), []);
    assert.deepEqual(B.customItems("Vim | x | y"), [], "only a list");
    assert.equal(B.customItems(Array.from({ length: 600 }, (_, i) => "k" + i + " | t")).length, B.CUSTOM_MAX);
});

test("the custom groups come after the binds' groups (filterSheet still finds them)", () => {
    const items = B.sheetItems([], [], []).concat(B.customItems(["Vim | dd | Xoá dòng"]).map(x => Object.assign(x, { label: x.text, groupLabel: x.group })));
    assert.equal(B.filterSheet(items, "vim xoa").length, 1);
});

test("customItems: a group named like an Object property works", () => {
    assert.deepEqual(B.customItems(["constructor | a | b", "toString | c | d"]).map(x => x.group), ["constructor", "toString"]);
});
