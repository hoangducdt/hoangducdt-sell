const test = require("node:test");
const assert = require("node:assert/strict");
const I = require("../lib/settingsindex.js");
const gen = require("../scripts/gen-settings-index.js");

test("committed index is up to date with the settings pages", () => {
    assert.deepEqual(I.ENTRIES, gen.build(), "run: node scripts/gen-settings-index.js");
});

test("index covers every page and known rows", () => {
    const pages = new Set(I.ENTRIES.map(e => e.page));
    for (const p of ["Chung", "Thanh trạng thái", "Âm thanh", "Thông báo & Nguồn", "Công cụ dòng lệnh", "Trợ lý AI"]) assert.ok(pages.has(p), p);
    assert.ok(I.ENTRIES.some(e => e.title === "Âm báo" && e.page === "Thông báo & Nguồn"));
});

test("search ignores diacritics/case, ranks title matches first, matches page names", () => {
    const r = I.search("am bao");
    assert.equal(r[0].title, "Âm báo");
    assert.ok(I.search("TỰ ẨN").some(e => e.title === "Tự ẩn bar"));
    assert.ok(I.search("launcher").every((e, i, a) => i === 0 || !(a[i - 1].score < e.score)));
    assert.deepEqual(I.search(""), []);
});

test("review: search also matches the translated title/desc/page (English UI)", () => {
    const I = require("../lib/settingsindex.js"), T = require("../lib/i18n.js");
    const en = s => T.tr(s, "en");
    const r = I.search("wallpaper", en);
    assert.ok(r.length > 0, "English word finds settings");
    assert.ok(r.some(e => e.page === "Hình nền"));
    assert.ok(I.search("hình nền").length > 0, "Vietnamese still works without tr");
    assert.ok(I.search("hình nền", en).length > 0, "Vietnamese still works with tr");
});

test("pages embedded in a page (window rules, animations) are indexed under it", () => {
    const e = gen.build();
    assert.ok(e.some(x => x.title === "Quy tắc cửa sổ" && x.page === "Cửa sổ"));
    assert.ok(e.some(x => x.title === "Tắt mọi hiệu ứng" && x.page === "Cửa sổ" && x.section === "Hiệu ứng"));
});

test("the visual niri options (layout / misc schema rows) are searchable under their page", () => {
  const e = gen.build();
  assert.ok(e.some(x => x.title === "Bóng đổ cửa sổ" && x.page === "Cửa sổ" && x.section === "Bố cục niri: thêm"));
  assert.ok(e.some(x => x.title === "Biến môi trường" && x.section === "Cấu hình niri: khác"));
  assert.ok(e.some(x => x.title === "Ẩn con trỏ khi gõ phím" && x.desc === "Hiện lại khi di chuột"));
});

// found checking 5.53 for real (2026-12-10): the feature switches (Chung → Tính năng) are drawn by a
// Repeater over lib/features.js, so searching "Trợ lý AI" / "Bảng phím tắt" never found the switch
test("feature switches are in the search index (from lib/features.js)", () => {
    const F = require("../lib/features.js");
    for (const f of F.FEATURES) assert.ok(I.ENTRIES.some(e => e.title === f.label && e.section === "Tính năng"), f.label);
});

// audit 9 R1-L8: "Trình phát ưu tiên" was in the search index while the row was hidden (no pinned player):
// searching it opened the Audio page with nothing there. The row is always there; with no pin it says so.
test("the preferred-player row is always shown, so its search entry leads somewhere (audit 9)", () => {
    const fs = require("node:fs"), path = require("node:path");
    const s = fs.readFileSync(path.join(__dirname, "../modules/settings/pages/AudioPage.qml"), "utf8");
    const row = s.slice(s.lastIndexOf("SettingRow {", s.indexOf('"Trình phát ưu tiên"')), s.indexOf('"Trình phát ưu tiên"'));
    assert.doesNotMatch(row, /visible:/);
    assert.match(s, /I18n\.tr\("Chưa ghim trình phát nào/);
});

// 6.137: the mouse-action rows (Bấm trái … Cuộn xuống, Menu bấm phải) exist only once a module is picked
// (a Repeater over `page.actMod ? [...] : []`, a row with `visible: page.actMod …`): a search hit on them
// found nothing to scroll to and left the page at its top. Such entries carry an anchor — the section
// heading that is always there — and the jump falls back to it.
test("rows shown only on a condition carry an anchor to their always-shown section (6.137)", () => {
    for (const t of ["Bấm trái", "Bấm phải", "Bấm giữa", "Cuộn lên", "Cuộn xuống", "Menu bấm phải"]) {
        const e = I.ENTRIES.find(x => x.title === t && x.page === "Thanh trạng thái");
        assert.ok(e, t);
        assert.equal(e.anchor, "Hành động chuột", t);
    }
    // an ordinary row has no anchor (the jump goes to the row itself)
    assert.equal(I.ENTRIES.find(x => x.title === "Tự ẩn bar").anchor, undefined);
});

test("jumpTarget: the row, else the page top; an anchored row is tried first, then its anchor (6.137)", () => {
    assert.deepEqual(I.jumpTarget({ page: "P", title: "P" }), { target: "", fallback: "", within: "" });
    assert.deepEqual(I.jumpTarget({ page: "P", title: "Row" }), { target: "Row", fallback: "", within: "" });
    assert.deepEqual(I.jumpTarget({ page: "P", title: "Row", anchor: "Sec" }), { target: "Row", fallback: "Sec", within: "" });
    assert.deepEqual(I.jumpTarget({ page: "P", title: "Row", group: "G" }), { target: "Row", fallback: "", within: "G" });
});

// 6.137: no two index entries are the same (a page embedding a schema page twice listed its rows twice)
test("the index has no duplicate entries (6.137)", () => {
    const seen = new Set();
    for (const e of I.ENTRIES) {
        const k = JSON.stringify(e);
        assert.ok(!seen.has(k), "twice: " + k);
        seen.add(k);
    }
});

test("a niri option label used in two groups names its group (6.137)", () => {
    const two = I.ENTRIES.filter(e => e.title === "Bấm hai nút = nút giữa");
    assert.deepEqual(two.map(e => e.group).sort(), ["Chuột thêm", "Touchpad thêm"]);
});
