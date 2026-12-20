const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../lib/welcome.js");

test("decide: a new machine is greeted once; an existing user gets no greeting when this arrives", () => {
    assert.equal(W.decide(null, "abc1234", false).show, "welcome");
    assert.equal(W.decide(null, "abc1234", true).show, "");          // config already there: not new
    // both record the version, so the next start is quiet
    assert.deepEqual(W.decide(null, "abc1234", true).state, { seen: "abc1234", prev: "" });
    assert.equal(W.decide({ seen: "abc1234", prev: "" }, "abc1234", true).show, "");
    assert.equal(W.decide({ seen: "abc1234", prev: "" }, "abc1234", true).state, null);   // nothing to write
});

test("decide: another version than last time → 'updated', remembering where it came from", () => {
    const d = W.decide({ seen: "abc1234", prev: "" }, "def5678", true);
    assert.equal(d.show, "updated");
    assert.deepEqual(d.state, { seen: "def5678", prev: "abc1234" });
    // not a git checkout (a package): no version, nothing to say
    assert.equal(W.decide({ seen: "abc1234", prev: "" }, "", true).show, "");
});

test("parseState: junk is 'never seen'; hashes must look like hashes", () => {
    assert.deepEqual(W.parseState('{"seen":"abc1234","prev":"0f0f0f0"}'), { seen: "abc1234", prev: "0f0f0f0" });
    assert.equal(W.parseState(""), null);
    assert.equal(W.parseState("{"), null);
    assert.deepEqual(W.parseState('{"seen":"abc1234","prev":"--output=/x"}'), { seen: "abc1234", prev: "" });
    assert.equal(W.parseState('{"seen":"$(rm)"}'), null);
});

test("logArgv: what changed since the previous version (or the latest ones); argv only, no shell", () => {
    assert.deepEqual(W.logArgv("/s", "abc1234"), ["git", "-C", "/s", "log", "--no-merges", "--date=short", "--format=%h%x09%ad%x09%s", "-n", "40", "abc1234..HEAD"]);
    assert.deepEqual(W.logArgv("/s", ""), ["git", "-C", "/s", "log", "--no-merges", "--date=short", "--format=%h%x09%ad%x09%s", "-n", "15"]);
    assert.deepEqual(W.logArgv("/s", "-p"), W.logArgv("/s", ""));
});

test("parseLog: hash, date, subject; documentation-only commits are left out", () => {
    const out = "a1b2c3d\t2026-12-03\t5.12: chọn màu gốc\nb2c3d4e\t2026-12-03\tdocs 5.0: dòng 9\nc3d4e5f\t2026-12-02\tsửa lỗi\tcó tab\n\n";
    assert.deepEqual(W.parseLog(out), [
        { hash: "a1b2c3d", date: "2026-12-03", subject: "Chọn màu gốc" },
        { hash: "c3d4e5f", date: "2026-12-02", subject: "Sửa lỗi\tcó tab" }
    ]);
});

test("What's new: the work-item codes are taken off, bookkeeping commits left out (audit 3 R4#9)", () => {
    const W = require("../lib/welcome.js");
    assert.equal(W.userSubject("4.16.2 R4#6: config set từ chối khoá lạ — test"), "Config set từ chối khoá lạ");
    assert.equal(W.userSubject("4.16 R3#6: install.sh chép lại helper root"), "Install.sh chép lại helper root");
    assert.equal(W.userSubject("4.16 R1#4, R1#9: niri-cfg-write bỏ qua symlink hỏng"), "Niri-cfg-write bỏ qua symlink hỏng");
    assert.equal(W.userSubject("5.37: chữ widget desktop hết răng cưa"), "Chữ widget desktop hết răng cưa");
    assert.equal(W.userSubject("4.16: làm tiếp từ đây — HIGH xong"), "");
    assert.equal(W.userSubject("4.16 R5#4: 100 vòng launcher/ai — nhật ký đo"), "");
    assert.equal(W.userSubject("4.16.2 R1#7: nhật ký"), "");
    assert.equal(W.userSubject("docs: x"), "");
});

// audit 4 R4#F6: "What's new" showed commit hashes and the dot installer's item numbers
test("userSubject: commit hashes and the installer's item numbers in brackets are taken off", () => {
    assert.equal(W.userSubject("Bỏ 'lệch Qt bản vá thì bỏ qua' (a5e326a): lệch là lệch — bộ cài tự build lại (dot 4.13)"), "Bỏ 'lệch Qt bản vá thì bỏ qua': lệch là lệch");
    assert.equal(W.userSubject("4.19 R2#3: bỏ định danh máy"), "Bỏ định danh máy");
});

// audit 5 R4#10: "Có gì mới" showed internal commits as they were ("▶ dot 4.22 xong (…) để audit lần 5 phủ"),
// and codes like "LOW R1#7+R5#5" stayed in front of the text
test("userSubject: internal bookkeeping (▶ …, \"xong: tài liệu\") hidden; level words and joined codes taken off (audit 5 R4#10)", () => {
    assert.equal(W.userSubject("▶ dot 4.22 xong (11 bản sửa) để audit lần 5 phủ"), "");
    assert.equal(W.userSubject("3.21 xong: tài liệu ×3 (kiểm thật trên máy đo), DONE ×3"), "");
    assert.equal(W.userSubject("4.25.1 LOW R1#7+R5#5, R3#15, R1#14: readme-shots dọn niri lồng — test"), "Readme-shots dọn niri lồng");
    assert.equal(W.userSubject("4.25.1 MEDIUM R2#7: git-guard chặn thêm — test"), "Git-guard chặn thêm");
    assert.equal(W.userSubject("4.25 R1#3+R3#10+R4#4: Giới thiệu nhận bản cài từ gói"), "Giới thiệu nhận bản cài từ gói");
    assert.equal(W.userSubject("3.21 (đang làm): tooltip khay — test"), "Tooltip khay");
    assert.equal(W.userSubject("5.48 Giới hạn sạc pin laptop: bật/tắt ngưỡng sạc"), "Giới hạn sạc pin laptop: bật/tắt ngưỡng sạc");
    assert.equal(W.userSubject("4.3.1: ▶ dot 4.22 xong (11 bản sửa) để audit lần 5 phủ"), "");
    assert.equal(W.userSubject("4.25 R2#5 (phần chung): test C.6 quét cả tệp nhị phân — test"), "");
    assert.equal(W.userSubject("4.25 R2#6 (phần chung): màn duyệt PKGBUILD hiện hết — test"), "Màn duyệt PKGBUILD hiện hết");
});

// audit 11 R4#6: About → "Recent changes" showed whole commit subjects of 200–400 characters, and the
// conventional "fix(scope, audit …):" prefix; ci / test / docs / refactor / chore commits say nothing to a user
test("a commit subject shows at most N characters and not ci:/test: lines", () => {
    const long = "fix(onedrive, audit 11 R1#5): không nối socket khi daemon chưa chạy — kiểm tệp socket trước, lùi 5 → 15 → 60 s; hết WARN; test fail trước (3 bản)";
    assert.equal(W.userSubject(long), "Không nối socket khi daemon chưa chạy");
    assert.equal(W.userSubject("feat(bar): thêm chip pin"), "Thêm chip pin");
    assert.equal(W.userSubject("fix(rgb, audit 11 R1#7): lệnh đặt đèn lỗi không còn im lặng; test fail trước (3 bản)"), "Lệnh đặt đèn lỗi không còn im lặng");
    for (const s of ["ci(audit 11 R2#10): job lint", "test(audit 11 R1#8): ca biên", "docs(4.37): xong", "refactor: tách hàm", "chore: dọn", "style: định dạng", "build: x", "test: y"])
        assert.equal(W.userSubject(s), "", s);
    const r = W.userSubject("sửa " + "rất ".repeat(60) + "dài");
    assert.ok(r.length <= W.SUBJECT_MAX && r.endsWith("…"), r);
});
