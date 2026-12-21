// 6.159.8.1: Sell's own OneDrive in the shell (lib/onedrivesell.js)
const test = require("node:test");
const assert = require("node:assert");
const S = require("../lib/onedrivesell.js");

test("request / parseLine", () => {
    assert.strictEqual(S.request("status"), '{"cmd":"status"}\n');
    assert.strictEqual(S.request("pin", "/m/a b.txt", 3), '{"cmd":"pin","id":3,"path":"/m/a b.txt"}\n');
    assert.deepStrictEqual(S.parseLine('{"ok":true,"result":{"state":"ok"}}'), { ok: true, result: { state: "ok" } });
    assert.strictEqual(S.parseLine("not json"), null);
    assert.strictEqual(S.parseLine("3"), null);
});

test("stateInfo, size, usage", () => {
    assert.strictEqual(S.stateInfo("offline").icon, "cloud_off");
    assert.strictEqual(S.stateInfo("").label, "Chưa chạy");
    assert.strictEqual(S.stateInfo("weird").label, "Có lỗi, sẽ tự thử lại");
    assert.strictEqual(S.size(512), "512 B");
    assert.strictEqual(S.size(1536), "1.5 KiB");
    assert.strictEqual(S.size(3 * 2 ** 30), "3.0 GiB");
    assert.deepStrictEqual(S.usage({ total: 100, used: 25 }), { pct: 0.25, used: 25, total: 100 });
    assert.strictEqual(S.usage(null).pct, 0);
    assert.strictEqual(S.usage({ total: 10, used: 20 }).pct, 1);
});

test("fromStatus + applyEvent + transferList + attention", () => {
    const m = S.fromStatus({ state: "ok", mount: "/m", quota: { total: 4, used: 1 }, queue: { upload: 2, delete: 1 },
        transfers: [{ path: "/m/b.bin", kind: "upload", done: 5, total: 10 }], failed: [], deletesHeld: 0 });
    assert.strictEqual(m.queued, 3);
    assert.strictEqual(m.quota.pct, 0.25);
    assert.ok(S.attention(m), "a transfer in progress shows the chip");
    let n = S.applyEvent(m, { event: "transfer", path: "/m/a.txt", kind: "download", done: 0, total: 4 });
    assert.notStrictEqual(n, m);
    assert.deepStrictEqual(S.transferList(n).map(t => [t.name, t.pct]), [["a.txt", 0], ["b.bin", 0.5]]);
    n = S.applyEvent(n, { event: "transfer", path: "/m/b.bin", kind: "upload", done: 10, total: 10 });
    n = S.applyEvent(n, { event: "transfer", path: "/m/a.txt", kind: "download", done: 4, total: 4 });
    assert.deepStrictEqual(S.transferList(n), []);
    assert.ok(!S.attention(n));
    n = S.applyEvent(n, { event: "state", state: "paused" });
    assert.ok(n.paused);
    assert.strictEqual(S.applyEvent(n, { event: "sent" }), n, "events with nothing to show keep the model");
    assert.ok(S.attention(S.fromStatus({ state: "ok", deletesHeld: 300 })));
    assert.ok(S.attention(S.fromStatus({ state: "need-login" })));
    // audit 6.160.8 R4-F3: a locked keyring is said as such, not "offline"
    assert.ok(S.attention(S.fromStatus({ state: "keyring-locked" })));
    assert.equal(S.stateInfo("keyring-locked").icon, "lock");
    // audit 6.160.8 R2-02: the application withdrawn is said, with the way out
    assert.ok(S.attention(S.fromStatus({ state: "app-revoked" })));
    // audit 6.160.8 R3c-L4: a full disk said in words, not SQLite's error
    assert.ok(S.attention(S.fromStatus({ state: "disk-full" })));
    assert.match(S.stateInfo("disk-full").label, /đầy/);
    // audit 6.160.8 R3-L1: the two drives notify under one application — each notice says which
    assert.match(S.brand(S.NOTICES.conflict.title, "gdrive"), /Google Drive/);
    assert.match(S.brand(S.NOTICES.failed.title, "gdrive"), /Google Drive/);
    // audit 6.160.8 R4-F9: Google's space is the account's, Gmail and Photos in it
    assert.match(S.quotaTitle("gdrive"), /Gmail/);
    assert.equal(S.quotaTitle("onedrive"), "Dung lượng OneDrive");
    assert.match(S.stateInfo("app-revoked").label, /ứng dụng của riêng bạn/);
    assert.ok(!S.attention(S.fromStatus({})), "no daemon: no chip");
});

test("underMount", () => {
    assert.ok(S.underMount("/home/u/OneDrive/a", "/home/u/OneDrive/"));
    assert.ok(S.underMount("/home/u/OneDrive", "/home/u/OneDrive"));
    assert.ok(!S.underMount("/home/u/OneDriveX/a", "/home/u/OneDrive"));
    assert.ok(!S.underMount("", "/m"));
});

test("transferBoundary: a transfer that starts or ends asks for the queue again, a progress step does not", () => {
    const m = S.fromStatus({ transfers: [{ path: "/m/a", kind: "upload", done: 1, total: 4 }] });
    assert.equal(S.transferBoundary(m, { event: "transfer", path: "/m/b", done: 0, total: 4 }), true);
    assert.equal(S.transferBoundary(m, { event: "transfer", path: "/m/a", done: 2, total: 4 }), false);
    assert.equal(S.transferBoundary(m, { event: "transfer", path: "/m/a", done: 4, total: 4 }), true);
    assert.equal(S.transferBoundary(m, { event: "state", state: "ok" }), false);
});

test("sign-in in the shell: the code from status, cleared by the login event; plain messages", () => {
    let m = S.fromStatus({ state: "need-login", login: { url: "https://example.invalid/devicelogin", code: "ABCD-EFGH", expiresIn: 900 } });
    assert.deepEqual(m.login, { url: "https://example.invalid/devicelogin", code: "ABCD-EFGH" });
    m = S.applyEvent(m, { event: "login", result: "declined" });
    assert.equal(m.login, null);
    assert.equal(m.loginResult, "declined");
    assert.match(S.loginMessage("declined"), /không cho phép/);
    assert.equal(S.loginMessage("ok"), "");
    assert.equal(S.fromStatus({}).login, null);
    assert.equal(S.failedLabel("upload"), "Chưa tải lên được");
    assert.equal(S.failedLabel("weird"), "Chưa đồng bộ được");
});

test("tray: sign-in first, then a held mass delete, errors, what is moving, else the state; space + transfers", () => {
    // (a big file: a small one has no row of its own — see "tray: the round's bar")
    const moving = { transfers: [{ path: "/m/a.bin", kind: "upload", done: 4 << 20, total: 8 << 20 }], queue: { upload: 3 }, quota: { total: 1000, used: 950 } };
    let c = S.tray(S.fromStatus(Object.assign({ state: "syncing" }, moving)));
    assert.equal(c.icon, "cloud_sync");
    assert.equal(c.error, false);
    assert.equal(c.text, "3");
    assert.equal(c.rows.length, 2);
    assert.equal(c.rows[0].label, "Dung lượng");
    assert.equal(c.rows[0].level, "warn");
    assert.deepEqual(c.rows[1], { label: "a.bin", value: "↑ 4.0 MiB / 8.0 MiB", progress: 0.5, level: "ok", upload: true, file: true });
    assert.equal(S.tray(S.fromStatus({ state: "need-login" })).label, "Cần đăng nhập");
    assert.equal(S.tray(S.fromStatus(Object.assign({ state: "syncing", deletesHeld: 250 }, moving))).text, "250");
    assert.equal(S.tray(S.fromStatus({ state: "ok", failed: [{ path: "/m/x", kind: "upload" }] })).icon, "sync_problem");
    c = S.tray(S.fromStatus({ state: "ok" }));
    assert.equal(c.icon, "cloud_done");
    assert.equal(c.text, "");
    assert.equal(S.tray(S.fromStatus({ state: "paused" })).icon, "pause_circle");
});

test("mountDirProblem: an empty or new folder, not inside / around the current one", () => {
    assert.equal(S.mountDirProblem("/home/u/Mây", "/home/u/OneDrive", 0), "");
    assert.equal(S.mountDirProblem("/home/u/Mây", "/home/u/OneDrive", -1), "");
    assert.match(S.mountDirProblem("/home/u/Docs", "/home/u/OneDrive", 3), /đang có tệp/);
    assert.match(S.mountDirProblem("/home/u/OneDrive/Sub", "/home/u/OneDrive", 0), /bên trong/);
    assert.match(S.mountDirProblem("/home/u", "/home/u/OneDrive", 5), /bên trong/);
    assert.equal(S.mountDirProblem("/home/u/OneDrive/", "/home/u/OneDrive", 300), "", "the same folder: nothing to change");
    assert.equal(S.mountDirProblem("", "/x", 0), "Chọn một thư mục");
    assert.equal(S.mountDirProblem("relative", "", 0), "Chọn một thư mục");
});

test("pause for a while (6.159.11.2): 2 / 8 / 24 hours as OneDrive's own; the request carries seconds; status has until when", () => {
    assert.deepEqual(S.PAUSE_HOURS, [2, 8, 24]);
    assert.deepEqual(JSON.parse(S.request("pause", "", 3, 7200)), { cmd: "pause", id: 3, for: 7200 });
    assert.deepEqual(JSON.parse(S.request("pause", "", 4)), { cmd: "pause", id: 4 }, "a plain pause: until resumed");
    assert.equal(S.fromStatus({ state: "paused", paused: true, pausedUntil: 1700000000 }).pausedUntil, 1700000000);
    assert.equal(S.fromStatus({ state: "ok" }).pausedUntil, 0);
    // a state event changes paused without the time: the status is asked again then
    const m = S.fromStatus({ state: "ok" });
    assert.equal(S.pauseChanged(m, { event: "state", state: "paused" }), true);
    assert.equal(S.pauseChanged(S.fromStatus({ state: "paused", paused: true }), { event: "state", state: "syncing" }), true);
    assert.equal(S.pauseChanged(m, { event: "state", state: "syncing" }), false);
    assert.equal(S.pauseChanged(m, { event: "transfer" }), false);
});

test("speed limits (6.159.11.3): none, then 1 / 5 / 10 / 50 MB/s", () => {
    assert.deepEqual(S.SPEED_MB, [0, 1, 5, 10, 50]);
});

// audit 6.159.10 R3-4: "installed" was "sell-onedrive is in the shell's PATH": a session started by bash /
// zsh without ~/.local/bin in it hid OneDrive from Settings and the tray
test("INSTALLED: the binary or the service found without PATH", () => {
    const { spawnSync } = require("node:child_process");
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "od-inst-"));
    const check = () => spawnSync("/bin/sh", ["-c", S.ACCOUNTS.onedrive.installed], { env: { HOME: home, PATH: "/usr/bin:/bin" } }).status;
    try {
        assert.notEqual(check(), 0, "nothing there");
        fs.mkdirSync(path.join(home, ".config/systemd/user"), { recursive: true });
        fs.writeFileSync(path.join(home, ".config/systemd/user/sell-onedrive.service"), "");
        assert.equal(check(), 0, "the service");
        fs.rmSync(path.join(home, ".config"), { recursive: true });
        fs.mkdirSync(path.join(home, ".local/bin"), { recursive: true });
        fs.writeFileSync(path.join(home, ".local/bin/sell-onedrive"), "", { mode: 0o755 });
        assert.equal(check(), 0, "the binary");
    } finally { fs.rmSync(home, { recursive: true }); }
});

test("notRunningReason (audit 6.159.10 UX-3 / R3-2): why a daemon turned on does not run, in plain words; the tray shows it", () => {
    assert.equal(S.notRunningReason(null), null);
    assert.equal(S.notRunningReason({}), null);
    const r = S.notRunningReason({ reason: "not-empty", dir: "/h/OneDrive" });
    assert.equal(r.label, S.NOT_RUNNING["not-empty"]);
    assert.deepEqual(r.args, ["/h/OneDrive"]);
    assert.equal(S.notRunningReason({ reason: "mount", dir: "/h/OneDrive" }).label, S.NOT_RUNNING.mount);
    assert.equal(S.notRunningReason({ reason: "something new" }).label, S.NOT_RUNNING.other);
    // (UX-7: turned on, never started — the service enabled without --now: Settings offers to start it)
    assert.deepEqual(S.notRunningReason({ reason: "stopped" }), { label: S.NOT_RUNNING.stopped, args: [] });
    const c = S.tray(Object.assign(S.fromStatus({}), { startError: { reason: "not-empty", dir: "/h/OneDrive" } }));
    assert.equal(c.error, true);
    assert.equal(c.label, "OneDrive chưa chạy được");
});

test("audit 6.160.8 R1-03: a folder given with .. is the folder it names; the other drive's hidden contents are not a folder to pick", () => {
    assert.notEqual(S.mountDirProblem("/d/B/../Cloud/x", "", 0, "/d/Cloud"), "");
    assert.notEqual(S.mountDirProblem("/d/./Cloud", "", 0, "/d/Cloud"), "");
    assert.notEqual(S.mountDirProblem("/d/.Cloud-data", "", 0, "/d/Cloud"), "");
    assert.notEqual(S.mountDirProblem("/d/.Cloud-data/x", "", 0, "/d/Cloud"), "");
    assert.equal(S.mountDirProblem("/d/.Cloud", "", 0, "/d/Cloud"), "");
    assert.equal(S.mountDirProblem("/d/Cloud2", "", 0, "/d/Cloud"), "");
});

test("6.160.7: the contents on the folder's disk — moving (a step, not an error), their disk gone, where they stayed and why", () => {
    const mv = { reason: "moving", dir: "/d/.OneDrive-data", detail: "37" };
    assert.deepEqual(S.notRunningReason(mv), { label: S.NOT_RUNNING.moving, args: ["37"] });
    const c = S.tray(Object.assign(S.fromStatus({}), { startError: mv }));
    assert.equal(c.error, false);
    assert.equal(c.label, "Đang chuyển dữ liệu");
    assert.deepEqual(S.notRunningReason({ reason: "disk", dir: "/d/x" }), { label: S.NOT_RUNNING.disk, args: ["/d/x"] });
    assert.deepEqual(S.filesLine(S.fromStatus({}).files), { text: S.FILES_HERE, args: [] });
    assert.deepEqual(S.filesLine(S.fromStatus({ files: { dir: "/d/.OneDrive-data", problem: "" } }).files), { text: S.FILES_HERE, args: [] });
    assert.deepEqual(S.filesLine({ dir: "/h/files", problem: "space" }), { text: S.FILES_SPACE, args: ["/h/files"] });
    assert.deepEqual(S.filesLine({ dir: "/h/files", problem: "denied" }), { text: S.FILES_OTHER, args: ["/h/files"] });
});

test("tray: failed transfers listed by file with what went wrong in plain words (the card only said 'failed')", () => {
    const m = S.fromStatus({ state: "ok", quota: { total: 100, used: 10 },
        failed: [{ kind: "upload", path: "/m/OneDrive/a/up.bin", error: "graph: HTTP 400 invalidRequest" },
                 { kind: "delete", path: "/m/OneDrive/old.txt", error: "x" }] });
    const c = S.tray(m);
    assert.equal(c.label, "Chưa đồng bộ được");
    assert.equal(c.n, 2);
    const rows = c.rows.filter(r => r.failed);
    assert.deepEqual(rows.map(r => [r.label, r.value, r.file, r.level]),
        [["up.bin", S.failedLabel("upload"), true, "high"], ["old.txt", S.failedLabel("delete"), true, "high"]]);
    assert.ok(!rows.some(r => /graph|HTTP/.test(r.value)), "never the raw error");
});

test("accountChange (audit 6.159.10 F-R2-04): another account signed in — what was done, until seen", () => {
    assert.equal(S.fromStatus({}).accountChange, null);
    const a = S.fromStatus({ accountChange: { count: 2, unsent: "/h/OneDrive 2026-12-19 15.04", backups: ["DOCUMENTS"] } }).accountChange;
    assert.deepEqual(a.lines, [{ text: S.ACCOUNT_UNSENT, args: [2, "/h/OneDrive 2026-12-19 15.04"] }, { text: S.ACCOUNT_BACKUP, args: [] }]);
    assert.equal(a.unsent, "/h/OneDrive 2026-12-19 15.04");
    assert.deepEqual(S.fromStatus({ accountChange: { count: 0 } }).accountChange.lines, [{ text: S.ACCOUNT_NONE, args: [] }]);
});

test("notices (6.159.11.4): OneDrive's own alerts, once on each change — never at the first status, never again while it lasts", () => {
    const ok = S.fromStatus({ state: "ok", quota: { total: 100, used: 50 } });
    const keys = (b, a, ev) => S.notices(b, a, ev).map(n => n.key);
    assert.deepEqual(keys(S.fromStatus({}), S.fromStatus({ state: "ok", deletesHeld: 9, failed: [{}], quota: { total: 100, used: 99 } })), [],
        "the first status after start: what is already so is not news");
    const held = S.fromStatus({ state: "ok", deletesHeld: 120, quota: { total: 100, used: 50 } });
    const n = S.notices(ok, held);
    assert.deepEqual(n.map(x => [x.key, x.arg]), [["deletes", 120]]);
    assert.ok(n[0].title && n[0].body && n[0].urgency === "critical");
    assert.deepEqual(keys(held, held), [], "still held: said once");
    // audit 6.159.10 F-R2-02: more deleted → told again (the old notice's "Delete" covers only what it told)
    assert.deepEqual(keys(held, S.fromStatus({ state: "ok", deletesHeld: 130, deletesUpTo: 77, quota: { total: 100, used: 50 } })), ["deletes"]);
    assert.equal(S.fromStatus({ deletesUpTo: 77 }).deletesUpTo, 77);
    assert.deepEqual(keys(ok, S.fromStatus({ state: "ok", failed: [{}, {}], quota: { total: 100, used: 50 } })), ["failed"]);
    assert.deepEqual(keys(ok, S.fromStatus({ state: "ok", quota: { total: 100, used: 96 } })), ["full"]);
    assert.deepEqual(keys(S.fromStatus({ state: "ok", quota: { total: 100, used: 96 } }), S.fromStatus({ state: "ok", quota: { total: 100, used: 97 } })), []);
    assert.deepEqual(keys(ok, S.fromStatus({ state: "need-login" })), ["login"]);
    assert.deepEqual(keys(S.fromStatus({ state: "" , error: "x" }), S.fromStatus({ state: "need-login" })), [], "nothing known before");
    assert.deepEqual(keys(ok, ok, { event: "synced", stats: { Conflicts: 2 } }).concat(keys(ok, ok, { event: "sent", stats: { Conflicts: 0 } })), ["conflict"]);
    assert.equal(S.notices(ok, ok, { event: "sent", stats: { Conflicts: 3 } })[0].arg, 3);
});

test("batch: one bar for a whole round of work (done / all), as OneDrive's own — small files have no progress of their own", () => {
    let b = S.batch(null, 210);
    assert.deepEqual(b, { total: 210, done: 0 });
    b = S.batch(b, 150);
    assert.deepEqual(b, { total: 210, done: 60 });
    b = S.batch(b, 160); // 20 more queued meanwhile
    assert.deepEqual(b, { total: 220, done: 60 });
    b = S.batch(b, 1);
    assert.deepEqual(b, { total: 220, done: 219 });
    assert.deepEqual(S.batch(b, 0), { total: 0, done: 0 }, "all done: the next round starts again");
});

test("tray: the round's bar, then every file moving now — small ones too (the user wants to see them)", () => {
    const m = Object.assign(S.fromStatus({ state: "syncing", queue: { upload: 150 },
        transfers: [{ path: "/m/a.txt", kind: "upload", done: 0, total: 4 }, { path: "/m/big.iso", kind: "upload", done: 50 << 20, total: 100 << 20 }] }),
        { batch: { total: 210, done: 60 } });
    const c = S.tray(m);
    const r = c.rows.find(x => x.label === "Tiến độ");
    assert.equal(r.value, "60 / 210");
    assert.ok(Math.abs(r.progress - 60 / 210) < 1e-9);
    assert.deepEqual(c.rows.filter(x => x.file).map(x => x.label), ["a.txt", "big.iso"]);
});

test("every word lib/onedrivesell.js hands the UI has its en / zh (tray labels, notices, failures, states)", () => {
    const I = require("../lib/i18n.js");
    const dict = I.DICT || I.dict || I;
    const words = new Set(["Tiến độ", "Dung lượng", "Đang truyền", "Chưa đồng bộ được", "Cần đăng nhập", "Xoá hàng loạt đang chờ xác nhận", "Có lỗi, sẽ tự thử lại"]);
    for (const n of Object.values(S.NOTICES)) { words.add(n.title); words.add(n.body); for (const a of n.actions || []) words.add(a.label); }
    for (const k of ["upload", "download", "mkdir", "move", "delete", "x"]) words.add(S.failedLabel(k));
    for (const st of Object.values(S.STATES)) words.add(st.label);
    for (const w of Object.values(S.KIND_LABEL)) words.add(w);
    for (const w of Object.values(S.AUTO_LABEL)) words.add(w);
    for (const w of Object.values(S.BACKUP_LABEL)) words.add(w);
    for (const w of Object.values(S.BACKUP_PROBLEM)) words.add(w);
    const missing = [...words].filter(w => !dict[w]);
    assert.deepEqual(missing, []);
});

test("fromActivity: the whole list — waiting (by name, kind, size, failed), how many in all, finished lately", () => {
    const a = S.fromActivity({ waiting: 612, pending: [{ path: "/m/a/x.txt", kind: "upload", size: 4, attempts: 0 },
        { path: "/m/b.bin", kind: "delete", size: 0, failed: true }],
        recent: [{ path: "/m/c.jpg", kind: "download", size: 2048, at: "2026-12-19T07:00:00Z" }] });
    assert.deepEqual(a.pending.map(p => [p.name, p.dir, p.kind, p.failed]), [["x.txt", "/m/a", "upload", false], ["b.bin", "/m", "delete", true]]);
    assert.equal(a.waiting, 612);
    assert.equal(a.more, 610, "listed 2 of 612");
    assert.deepEqual(a.recent.map(r => [r.name, r.kind, r.size, r.at]), [["c.jpg", "download", 2048, Date.parse("2026-12-19T07:00:00Z")]]);
    assert.deepEqual(S.fromActivity(null), { pending: [], waiting: 0, more: 0, recent: [] });
    assert.equal(S.KIND_LABEL.upload, "Tải lên");
});

test("the held-deletion notice carries its answers (no trip into Settings): delete in the cloud, or keep", () => {
    assert.deepEqual(S.NOTICES.deletes.actions.map(a => a.key), ["delete", "keep"]);
    assert.deepEqual(S.noticeAction("delete\n"), "confirmDeletes");
    assert.deepEqual(S.noticeAction("keep"), "keepDeletes");
    assert.equal(S.noticeAction(""), "", "dismissed: nothing");
    assert.equal(S.noticeAction("rm -rf"), "");
});

test("tray: during a round the file list keeps 6 places (the buttons below do not jump as files come and go)", () => {
    const m = { state: "syncing", queued: 3, batch: { total: 9, done: 6 },
                transfers: [{ path: "a.txt", kind: "upload", done: 1, total: 2 }] };
    assert.equal(S.tray(m).slots, 6);
    assert.equal(S.tray(Object.assign({}, m, { transfers: [] })).slots, 6, "between two files: still 6");
    const idle = S.tray({ state: "idle", failed: [{ path: "x.txt", kind: "upload" }] });
    assert.equal(idle.slots, 1, "nothing moving: as many as shown");
    assert.ok(S.tray(m).rows.filter(r => r.file).length <= 6);
});

test("tray: a small file shows its way and size (one request: no '0 B / 3 B'), a big one its progress", () => {
    const rows = S.tray({ state: "syncing", transfers: [{ path: "a.txt", kind: "upload", done: 0, total: 3 },
                                                        { path: "b.iso", kind: "download", done: 5 << 20, total: 10 << 20 }] }).rows.filter(r => r.file);
    assert.equal(rows[0].value, "↑ " + S.size(3));
    assert.equal(rows[1].value, "↓ " + S.size(5 << 20) + " / " + S.size(10 << 20));
});

test("recently deleted (6.159.11.6): the list by name and folder, newest first; undelete names the item; why it failed in plain words", () => {
    const r = S.fromDeleted({ items: [
        { item: "d/f", path: "/home/u/OneDrive/Docs/a.txt", dir: false, size: 5, at: "2026-12-19T08:00:00Z" },
        { item: "d/o", path: "/home/u/OneDrive/Old", dir: true, size: 0, at: "2026-12-19T07:00:00Z" }] }, "/home/u/OneDrive");
    assert.deepEqual(r[0], { item: "d/f", name: "a.txt", folder: "Docs", isDir: false, size: 5, at: Date.parse("2026-12-19T08:00:00Z") });
    assert.equal(r[1].folder, "", "at the top of OneDrive");
    assert.deepEqual(S.fromDeleted(null, "/x"), []);
    assert.equal(JSON.parse(S.request("undelete", "", 3, 0, "d/f")).item, "d/f");
    assert.equal(S.undeleteProblem("no longer in the OneDrive recycle bin"), "Mục này không còn trong thùng rác OneDrive");
    assert.equal(S.undeleteProblem("graph: HTTP 409"), "Chưa khôi phục được, thử lại sau");
});

// audit 6.159.10 UX-4: after "Keep" Settings said "Freed, except files changed here…": the reply's "kept" was
// read before the command — the message is chosen by the command now
// audit 6.159.10 F-28: names from someone else's shared folder were shown as they are — a right-to-left
// override made "gpj.exe" read as "exe.jpg", control characters broke the line
// audit 6.159.10 F-20: a command for the service given while one ran was dropped (a Process already
// running ignores running = true): a second setting changed during a restart never took
test("procStart / procDone: a command given while one runs runs after it — the last one given", () => {
    let r = S.procStart(S.PROC_IDLE, ["a"]);
    assert.deepEqual(r.run, ["a"]);
    r = S.procStart(r.st, ["b"]);
    assert.equal(r.run, null);
    r = S.procStart(r.st, ["c"]);
    assert.equal(r.run, null);
    r = S.procDone(r.st);
    assert.deepEqual(r.run, ["c"]);
    r = S.procDone(r.st);
    assert.equal(r.run, null);
    assert.deepEqual(r.st, S.PROC_IDLE);
});

test("shown names: no control or direction characters, in transfers, failures, activity and deleted items", () => {
    const evil = "photo\u202Egpj.exe\u0007\u200F\u2066x";
    assert.equal(S.shownName(evil), "photogpj.exex");
    const m = S.fromStatus({ transfers: [{ path: "/m/" + evil, kind: "download", done: 0, total: 1 }], failed: [{ path: "/m/" + evil, kind: "upload" }] });
    assert.equal(S.transferList(m)[0].name, "photogpj.exex");
    assert.equal(S.tray(m).rows.find(r => r.failed).label, "photogpj.exex");
    assert.equal(S.fromActivity({ pending: [{ path: "a/" + evil, kind: "upload" }] }).pending[0].name, "photogpj.exex");
    assert.equal(S.fromDeleted({ items: [{ path: "/m/d\u202E/" + evil }] }, "/m")[0].name, "photogpj.exex");
    assert.equal(S.fromDeleted({ items: [{ path: "/m/d\u202E/" + evil }] }, "/m")[0].folder, "d");
});

test("commandMessage: by the command, not by what the reply holds", () => {
    assert.deepEqual(S.commandMessage("keepDeletes", { kept: 57 }), { text: "Đã giữ lại %1 mục", args: [57] });
    assert.deepEqual(S.commandMessage("free", { kept: "files changed here" }), { text: "Đã giải phóng, trừ tệp đang sửa chưa tải lên", args: [] });
    assert.deepEqual(S.commandMessage("free", {}), { text: "", args: [] });
    assert.deepEqual(S.commandMessage("confirmDeletes", { confirmed: 3 }), { text: "Đã cho phép xoá %1 mục trên mây", args: [3] });
    assert.deepEqual(S.commandMessage("retry", { retried: 2 }), { text: "Thử lại %1 thao tác", args: [2] });
    assert.deepEqual(S.commandMessage("pin", {}), { text: "", args: [] });
});

// audit 6.159.10 UX-19: a held mass deletion was counted as moving ("0 / 120 · 120 operations waiting")
test("fromStatus: deletions held back are not counted as waiting to move", () => {
    const m = S.fromStatus({ queue: { delete: 120, upload: 2 }, deletesHeld: 120 });
    assert.equal(m.queued, 2);
    assert.equal(S.fromStatus({ queue: { delete: 5 }, deletesHeld: 0 }).queued, 5);
});

test("auto-pause after a restart (audit 6.159.10 F-07 / UX-5): the shell started again knows its own pause by the daemon's pausedBy; the daemon started again (not paused) is paused again", () => {
    assert.equal(S.request("pause", "", 1, 0, "", "auto"), '{"cmd":"pause","id":1,"by":"auto"}\n');
    assert.equal(S.fromStatus({ paused: true, pausedBy: "auto" }).pausedBy, "auto");
    // UX-5: the shell's state fresh, the daemon paused by the auto-pause — on a free network it takes up
    let r = S.autoStep(S.AUTO_START, "metered", true, "auto");
    assert.equal(r.act, "");
    assert.equal(S.autoStep(r.st, "", true, "auto").act, "resume");
    // … a pause of the user's own still never undone
    r = S.autoStep(S.AUTO_START, "metered", true, "user");
    assert.equal(S.autoStep(r.st, "", true, "user").act, "");
    // F-07: the daemon started again (paused no more): the state starts afresh on connecting → paused again
    assert.equal(S.autoStep(S.autoOnConnect(), "metered", false, "").act, "pause");
});

test("auto-pause (6.159.11.9), as OneDrive's own: on a metered network / in battery saver it pauses, and takes up again when that ends; a user's own pause is never undone; 'sync anyway' holds until the reason changes", () => {
    assert.equal(S.autoReason({ metered: true, saver: true }, { metered: true, saver: true }), "metered");
    assert.equal(S.autoReason({ metered: false, saver: true, onBattery: true }, { metered: true, saver: true }), "saver");
    assert.equal(S.autoReason({ metered: true, saver: false }, { metered: false, saver: true }), "", "the option off");
    let st = S.AUTO_START;
    let r = S.autoStep(st, "metered", false);
    assert.equal(r.act, "pause"); st = r.st;
    r = S.autoStep(st, "metered", true);           // still metered, still paused: nothing
    assert.equal(r.act, ""); st = r.st;
    r = S.autoStep(st, "", true);                  // back on a free network: takes up again
    assert.equal(r.act, "resume"); st = r.st;
    assert.equal(S.autoStep(st, "", false).act, "");
    // a status from before the pause arrived (still unpaused): not taken for the user resuming
    r = S.autoStep(S.AUTO_START, "saver", false);
    r = S.autoStep(r.st, "saver", false);
    assert.equal(r.act, "");
    assert.equal(S.autoStep(r.st, "saver", true).st.auto, true);
    // the user paused it: a metered network then a free one does not resume it
    r = S.autoStep(S.AUTO_START, "metered", true);
    assert.equal(r.act, "");
    assert.equal(S.autoStep(r.st, "", true).act, "");
    // auto-paused, then the user resumed (sync anyway): not paused again while still metered…
    r = S.autoStep(S.AUTO_START, "metered", false);
    r = S.autoStep(r.st, "metered", true); st = r.st;    // (paused, seen)
    r = S.autoStep(st, "metered", false);
    assert.equal(r.act, ""); st = r.st;
    assert.equal(S.autoStep(st, "metered", false).act, "");
    // …but the next reason (battery saver) pauses again
    assert.equal(S.autoStep(st, "saver", false).act, "pause");
});

test("tray: paused by itself says why (metered network / battery saver), a plain pause says paused", () => {
    assert.equal(S.tray({ state: "paused", paused: true, autoPaused: "metered" }).label, "Tạm dừng vì mạng tính phí");
    assert.equal(S.tray({ state: "paused", paused: true, autoPaused: "saver" }).label, "Tạm dừng vì đang tiết kiệm pin");
    assert.equal(S.tray({ state: "paused", paused: true }).label, "Đã tạm dừng");
});

test("folder backup (6.159.11.8): each folder in words, where it is, whether backed up, how far a move is, why it stopped", () => {
    const f = S.fromBackup({ folders: [
        { key: "DESKTOP", local: "/home/u/Desktop", target: "/home/u/OneDrive/Desktop", on: false },
        { key: "DOCUMENTS", local: "/home/u/Tài liệu", target: "/home/u/OneDrive/Documents", on: true },
        { key: "PICTURES", local: "/home/u/Ảnh", target: "/home/u/OneDrive/Pictures", on: false, moving: { done: 3, total: 10 } }] });
    assert.deepEqual(f.map(x => x.label), ["Màn hình nền", "Tài liệu", "Thư mục Ảnh"]);
    assert.equal(f[1].on, true);
    assert.deepEqual(f[2].moving, { done: 3, total: 10 });
    assert.equal(f[0].moving, null);
    assert.equal(S.fromBackup({ folders: [{ key: "PICTURES", local: "", on: false, moving: { error: "copy: EIO" } }] })[0].failed, true);
    assert.deepEqual(S.fromBackup(null), []);
    // audit 6.159.10 F-05: a folder never moved says why; files left (names OneDrive refuses) counted
    const p = S.fromBackup({ folders: [{ key: "DOCUMENTS", local: "/h/Documents", problem: "holds-drive" }, { key: "PICTURES", on: true, left: 2 }] });
    assert.equal(p[0].problem, "Không sao lưu được: thư mục này chứa thư mục OneDrive");
    assert.equal(p[1].left, 2);
    assert.equal(S.fromBackup({ folders: [{ key: "DESKTOP", problem: "weird" }] })[0].problem, "");
});

// audit 6.159.10 F-R2-16: the copy here of a file deleted elsewhere stays keepDeletedDays (the daemon's
// default 7) — Settings says how long, as the daemon reads it
test("keepDeletedDays: the daemon's own reading of onedrive.json", () => {
    assert.equal(S.keepDeletedDays({}), 7);
    assert.equal(S.keepDeletedDays({ keepDeletedDays: 0 }), 7);
    assert.equal(S.keepDeletedDays({ keepDeletedDays: -2 }), 7);
    assert.equal(S.keepDeletedDays({ keepDeletedDays: "3" }), 7);
    assert.equal(S.keepDeletedDays({ keepDeletedDays: 3 }), 3);
    assert.equal(S.keepDeletedDays({ keepDeletedDays: 0.5 }), 0.5);
});

// audit 6.159.10 R3-7: battery saver paused a desktop on mains power too — only on battery, as OneDrive's own
test("autoReason: battery saver pauses only on battery", () => {
    assert.equal(S.autoReason({ saver: true, onBattery: false }, { saver: true }), "");
    assert.equal(S.autoReason({ saver: true, onBattery: true }, { saver: true }), "saver");
    assert.equal(S.autoReason({ metered: true, saver: true, onBattery: false }, { metered: true, saver: true }), "metered");
});

// audit 6.159.10 R3-6: a git pull loads the new QML at once, the daemon is built only by the installer —
// a changed command failed with no word. Settings asks onedrive-build.sh --check and offers to update.
test("buildCheck: the build script's --check, in states", () => {
    assert.equal(S.buildCheck("stale\n"), "stale");
    assert.equal(S.buildCheck("ok\n"), "ok");
    assert.equal(S.buildCheck("missing\n"), "missing");
    assert.equal(S.buildCheck(""), "");
    assert.equal(S.buildCheck("go: something\n"), "");
});

// audit 6.159.10 UX-8: before signing in, backup / pause / speed rows took clicks that could only fail
// (a backup switch: mkdir in a drive not there, then a wrong "turn it on again")
test("signedIn: running and past the sign-in", () => {
    assert.equal(S.signedIn(true, "ok"), true);
    assert.equal(S.signedIn(true, "offline"), true);
    assert.equal(S.signedIn(true, "need-login"), false);
    assert.equal(S.signedIn(true, ""), false);
    assert.equal(S.signedIn(false, "ok"), false);
});

// audit 6.159.10 UX-16: send's optional parameters were typed string / int in QML — a missing one became
// the word "undefined", sent as "item":"undefined" with every command
test("send: optional parameters untyped in QML; request leaves out what is not given", () => {
    const qml = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "services/CloudDrive.qml"), "utf8");
    const sig = qml.match(/function send\(([^)]*)\)/)[1];
    assert.equal(sig, "cmd: string, path: var, seconds: var, item: var, by: var, kbps: var, value: var, max: var");
    assert.equal(S.request("status", "", 1), '{"cmd":"status","id":1}\n');
    assert.equal(S.request("limit", "", 2, 0, "upload", "", 500), '{"cmd":"limit","id":2,"item":"upload","kbps":500}\n');
    assert.equal(S.request("limit", "", 3, 0, "upload", "", 0), '{"cmd":"limit","id":3,"item":"upload"}\n');
    assert.equal(S.request("limit", "", 4, 0, "cacheGB", "", 0, 50), '{"cmd":"limit","id":4,"item":"cacheGB","value":50}\n');
    assert.equal(S.request("activity", "", 5, 0, "", "", 0, 0, 500), '{"cmd":"activity","id":5,"max":500}\n');
});

test("liveArgs: speed limits, cache size and days kept taken while running, the folder not (UX-6, UX-18)", () => {
    assert.deepEqual(S.liveArgs("uploadKBps", 500), { item: "upload", kbps: 500, value: 0 });
    assert.deepEqual(S.liveArgs("downloadKBps", 0), { item: "download", kbps: 0, value: 0 });
    assert.deepEqual(S.liveArgs("cacheLimitGB", 50), { item: "cacheGB", kbps: 0, value: 50 });
    assert.deepEqual(S.liveArgs("keepDeletedDays", 30), { item: "keepDays", kbps: 0, value: 30 });
    assert.equal(S.liveArgs("mountDir", "/x"), null);
    assert.equal(S.liveArgs("toString", 1), null);
});

// audit 6.159.10 UX-18: no place for the cache size / the days a file deleted elsewhere is kept; "Đang truyền"
// and "Hoạt động" counted what waits from two answers (status, activity) — they disagreed
test("cache size / days kept: choices and defaults (as the daemon's); one count of what waits", () => {
    assert.deepEqual(S.CACHE_GB, [5, 10, 20, 50, 100]);
    assert.deepEqual(S.KEEP_DAYS, [1, 3, 7, 30]);
    assert.equal(S.cacheLimitGB({}), 20);
    assert.equal(S.cacheLimitGB({ cacheLimitGB: 50 }), 50);
    assert.equal(S.cacheLimitGB({ cacheLimitGB: -1 }), 20);
    assert.deepEqual(S.activityLine({ queued: 3 }, { waiting: 5 }), { text: "%1 thao tác đang chờ", args: [3] });
    assert.deepEqual(S.activityLine({ queued: 0 }, { waiting: 2 }), { text: "Không có gì đang chờ", args: [] });
});

// audit 6.159.10 UX-9: the backup state was asked again only while the list was empty — changed by the
// command line, or the daemon restarted, Settings kept the old one
test("WATCH: what Settings asks every 2 s while it shows, the backup state too", () => {
    assert.deepEqual(S.WATCH, ["activity", "deleted", "backup"]);
});

// audit 6.159.10 UX-11: the answer to a command stayed at the end of Settings for good, far from the button
test("MESSAGE_MS: a command's answer goes by itself after a few seconds", () => {
    assert.ok(S.MESSAGE_MS >= 4000 && S.MESSAGE_MS <= 10000, String(S.MESSAGE_MS));
});

// audit 6.159.10 UX-12: en said "Login" where its errors said "Sign in", and "Images" for the Pictures folder
test("i18n: sign in is 'Sign in'; the backed-up Pictures folder is 'Pictures'", () => {
    const I = require("../lib/i18n.js");
    assert.equal(I.DICT["Đăng nhập"][0], "Sign in");
    assert.equal(I.DICT[S.BACKUP_LABEL.PICTURES][0], "Pictures");
    assert.equal(I.DICT[S.BACKUP_LABEL.DOCUMENTS][0], "Documents");
    assert.equal(I.DICT[S.BACKUP_LABEL.DESKTOP][0], "Desktop");
});

// audit 6.159.10 UX-13: dead OneDrive strings stayed in lib/i18n.js (one naming an old tool)
test("i18n: every OneDrive string is used", () => {
    const I = require("../lib/i18n.js"), fs = require("node:fs"), path = require("node:path"), cp = require("node:child_process");
    const root = path.join(__dirname, "..");
    const files = cp.execSync('git ls-files "*.qml" "*.js" "*.py" "*.sh" "*.go"', { cwd: root }).toString().split("\n")
        .filter(f => f && !/^lib\/(i18n|settingsindex)\.js$/.test(f) && !f.startsWith("tests/"));
    const all = files.map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n");
    const dead = Object.keys(I.DICT).filter(k => /onedrive/i.test(k) && !all.includes(k));
    assert.deepEqual(dead, []);
});

// audit 6.159.10 UX-11: a command's answer showed at one place, far from the button pressed (a restore at the
// end of the page answered at its top, out of sight) — each shows where it was asked
test("messagePlace: the answer next to what was pressed", () => {
    assert.equal(S.messagePlace("undelete"), "deleted");
    assert.equal(S.messagePlace("backupStart"), "backup");
    assert.equal(S.messagePlace("backupStop"), "backup");
    assert.equal(S.messagePlace("keepDeletes"), "deletes");
    assert.equal(S.messagePlace("confirmDeletes"), "deletes");
    assert.equal(S.messagePlace("retry"), "failed");
    assert.equal(S.messagePlace("free"), "top");
    assert.equal(S.messagePlace(""), "top");
    assert.equal(S.messagePlace("toString"), "top");
});

// audit 6.159.10 UX-15: "Vừa xong" showed only HH:mm (yesterday's looked like today's); the deleted list
// wrote dd/MM in every language — today: the time; another day: the date as the language writes it
test("stampFormat: the time today; another day the date, by language", () => {
    const now = new Date(2026, 11, 19, 15, 0).getTime();
    assert.equal(S.stampFormat(new Date(2026, 11, 19, 8, 5).getTime(), now, "vi"), "HH:mm");
    assert.equal(S.stampFormat(new Date(2026, 11, 18, 23, 59).getTime(), now, "vi"), "dd/MM HH:mm");
    assert.equal(S.stampFormat(new Date(2026, 11, 18, 23, 59).getTime(), now, "en"), "M/d HH:mm");
    assert.equal(S.stampFormat(new Date(2026, 11, 18, 23, 59).getTime(), now, "zh"), "M月d日 HH:mm");
    assert.equal(S.stampFormat(new Date(2025, 11, 19, 8, 0).getTime(), now, "en"), "M/d/yyyy HH:mm"); // (another year)
    assert.equal(S.stampFormat(new Date(2025, 11, 19, 8, 0).getTime(), now, "xx"), "dd/MM/yyyy HH:mm");
});

// audit 6.159.10 UX-15: a backup row with no folder on this machine began with " · " — each line whole
test("backupLine: what a backup row says; no stray separator", () => {
    const b = (o) => Object.assign({ key: "DESKTOP", local: "/h/Desktop", target: "/h/OneDrive/Desktop", on: false, left: 0, problem: "", failed: false, moving: null }, o);
    assert.deepEqual(S.backupLine(b({ moving: { done: 2, total: 9 } })), { text: "Đang chuyển %1 / %2 tệp", args: [2, 9] });
    assert.deepEqual(S.backupLine(b({ failed: true })), { text: "Chưa chuyển xong — bật lại để chuyển tiếp", args: [] });
    assert.deepEqual(S.backupLine(b({ on: true, left: 2 })), { text: "Đã sao lưu vào %1 · %2 tệp có tên OneDrive không nhận vẫn ở %3", args: ["/h/OneDrive/Desktop", 2, "/h/Desktop"] });
    assert.deepEqual(S.backupLine(b({ on: true })), { text: "Đã sao lưu vào %1", args: ["/h/OneDrive/Desktop"] });
    assert.deepEqual(S.backupLine(b({ problem: "Không sao lưu được: máy thiếu gói xdg-user-dirs" })), { text: "Không sao lưu được: máy thiếu gói xdg-user-dirs", args: [] });
    assert.deepEqual(S.backupLine(b({})), { text: "%1 · bật để chuyển vào OneDrive", args: ["/h/Desktop"] });
    assert.deepEqual(S.backupLine(b({ local: "" })), { text: "Bật để chuyển vào OneDrive", args: [] });
});

// audit 6.159.10 P5-6: activity looked up 500 waiting operations every 2 s for a list showing 10 — it asks
// for what it shows: 10, or all when "Show all"
test("watchMax: the activity list asks for what it shows; the rest need no count", () => {
    assert.equal(S.watchMax("activity", false), 10);
    assert.equal(S.watchMax("activity", true), 500);
    assert.equal(S.watchMax("deleted", true), 0);
    assert.equal(S.watchMax("backup", false), 0);
});

// audit 6.159.10 P5-10: with the service turned off the shell tried the socket every 5 s for ever — the
// service off, the daemon is not coming: a try a minute (turned on here, it is 5 s again at once)
test("pollMs: status every 15 s connected; a try every 5 s, every 60 s with the service off", () => {
    assert.equal(S.pollMs(true, "enabled"), 15000);
    assert.equal(S.pollMs(false, "enabled"), 5000);
    assert.equal(S.pollMs(false, ""), 5000); // (no service: run by hand — it may start any time)
    assert.equal(S.pollMs(false, "disabled"), 60000);
    assert.equal(S.pollMs(true, "disabled"), 15000);
});

// audit 11 R1#5: installed, the daemon not running — a connect every 5 s logged a socket WARN each time
// (100 lines in 8 min): the shell connects only once the socket file is there, and the checks back off
test("pollMs: backs off while the daemon is not there (5 → 15 → 60 s)", () => {
    assert.equal(S.pollMs(false, "enabled", 0), 5000);
    assert.equal(S.pollMs(false, "enabled", 2), 5000);
    assert.equal(S.pollMs(false, "enabled", 3), 15000);
    assert.equal(S.pollMs(false, "", 5), 15000);
    assert.equal(S.pollMs(false, "enabled", 6), 60000);
    assert.equal(S.pollMs(false, "enabled", 600), 60000);
    assert.equal(S.pollMs(true, "enabled", 9), 15000);
});
test("no connect attempt while the socket file is not there", () => {
    const qml = require("fs").readFileSync(require("path").join(__dirname, "..", "services", "CloudDrive.qml"), "utf8");
    assert.match(qml, /command: S\.sockProbeCommand\(root\.socketPath\)/, "the socket file is looked for before a connect");
    assert.match(S.sockProbeCommand("/s").join(" "), /\[ -S "\$1" \]/);
    assert.match(qml, /S\.pollMs\(sock\.connected, root\.service, root\.missed\)/);
});

// audit 11 R1#1: a key set in Settings is merged into the file as it is now — keys written outside the shell
// (clientId…) stay; a broken file is not overwritten
test("mergeOption: setOption keeps keys written outside the shell; broken JSON → null", () => {
    assert.deepEqual(JSON.parse(S.mergeOption('{"clientId":"abc","cacheLimitGB":5}', "uploadKBps", 100)), { clientId: "abc", cacheLimitGB: 5, uploadKBps: 100 });
    assert.match(S.mergeOption("", "mountDir", "/m"), /^\{\n {2}"mountDir": "\/m"\n\}\n$/);
    assert.equal(S.mergeOption('{"clientId": "abc",', "mountDir", "/m"), null);
    assert.equal(S.mergeOption("[1,2]", "mountDir", "/m"), null);
    assert.equal(S.mergeOption("null", "mountDir", "/m"), null);
});

// audit 11 R4#3: one flick of a folder-backup switch moved Desktop / Documents / Pictures (tens of GB, the XDG
// folder changed) into OneDrive with no question. Turning one on asks first (how many files, how big, that
// turning it off later leaves them in OneDrive); taking up a move that failed, or turning off, does not.
test("backupToggle: the switch asks first before a move; resume / off go straight", () => {
    const b = { key: "DOCUMENTS", local: "/home/u/Documents", on: false, failed: false, moving: null };
    assert.equal(S.backupToggle(b, true), "ask");
    assert.equal(S.backupToggle(Object.assign({}, b, { failed: true }), true), "start");
    assert.equal(S.backupToggle(Object.assign({}, b, { on: true }), false), "stop");
    assert.deepEqual(S.backupStats("1234\n5368709120\n"), { files: 1234, bytes: 5368709120 });
    assert.equal(S.backupStats("x"), null);
});
test("QML: a backup switch's onToggled never calls backupSet directly", () => {
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../modules/settings/CloudDriveSection.qml"), "utf8");
    for (const m of src.matchAll(/onToggled:\s*([^\n]+)/g)) assert.doesNotMatch(m[1], /backupSet\(modelData\.key,\s*checked\)/);
});

// audit 11 R5#1: each "transfer" event rebuilt the model and every bar's tray chip — ~1 % CPU, 17-22 wakeups/s
// while syncing. Progress inside a transfer is gathered (the latest per file) and applied at most once a
// second; a transfer starting or ending goes at once (the queue counts are asked then).
test("pendTransfer keeps the latest progress per file; flushing it gives the same model as every event applied", () => {
    let m = S.applyEvent({ transfers: {} }, { event: "transfer", path: "/a", kind: "upload", done: 0, total: 100 });
    let pend = {}, each = m;
    for (let i = 1; i < 1000; i++) {
        const ev = { event: "transfer", path: i % 2 ? "/a" : "/b", kind: "upload", done: i / 20, total: 100 };
        if (ev.path === "/b" && !each.transfers["/b"]) { each = S.applyEvent(each, ev); m = S.applyEvent(m, ev); continue; }
        assert.equal(S.transferBoundary(m, ev), false);
        each = S.applyEvent(each, ev);
        pend = S.pendTransfer(pend, ev);
    }
    assert.equal(Object.keys(pend).length, 2, "one entry per file");
    assert.deepEqual(S.flushTransfers(m, pend), each);
    assert.equal(S.flushTransfers(m, {}), m, "nothing pending: the same model (no rebinding)");
});

// audit 11 R4#4: on first use (installed, never signed in) the first status is need-login — "nothing known
// before" said nothing, and the installer's log line was the only hint. Said once per session now.
test("notices: the first status being need-login says so once", () => {
    const keys = (b, a, once) => S.notices(b, a, null, once).map(n => n.key);
    const first = S.fromStatus({ state: "need-login" });
    assert.deepEqual(keys(S.fromStatus({}), first, { loginTold: false }), ["firstLogin"]);
    assert.deepEqual(keys(S.fromStatus({}), first, { loginTold: true }), [], "once a session");
    assert.deepEqual(keys(S.fromStatus({}), S.fromStatus({ state: "ok" }), { loginTold: false }), []);
    assert.deepEqual(keys(first, first, { loginTold: false }), [], "only the first status");
    const n = S.notices(S.fromStatus({}), first, null, { loginTold: false })[0];
    assert.ok(n.title && n.body && S.NOTICES.firstLogin);
    const qml = require("fs").readFileSync(require("path").join(__dirname, "..", "services", "CloudDrive.qml"), "utf8");
    assert.match(qml, /S\.notices\(before, after, ev, \{ loginTold: root\.loginTold \}\)/);
    assert.match(qml, /n\.key === "firstLogin"[^\n]*root\.loginTold = true|root\.loginTold = true/);
});

// 6.160.5: one library and one set of texts for both drives; Google Drive's are OneDrive's with the names put in
test("ACCOUNTS: the two drives share nothing on disk or in systemd", () => {
    const [a, b] = [S.ACCOUNTS.onedrive, S.ACCOUNTS.gdrive];
    for (const k of ["name", "unit", "socket", "dir", "cfg", "installed"]) assert.notEqual(a[k], b[k], k);
    const D = require("../lib/defaults.js").DEFAULTS;
    for (const x of [a, b]) assert.deepEqual(D[x.cfg], { pauseMetered: true, pauseSaver: true }, x.cfg);
});
test("brand + I18n: Google Drive's texts are translated, no word of OneDrive or Microsoft in them", () => {
    const { DICT, tr } = require("../lib/i18n.js");
    for (const k of Object.keys(DICT).filter(x => /OneDrive|Microsoft/.test(x) && !/Google/.test(x))) {
        const t = S.brand(k, "gdrive");
        assert.equal(S.brand(k, "onedrive"), k);
        assert.doesNotMatch(t, /OneDrive|Microsoft/);
        if (k === "OneDrive") continue;
        for (const l of ["en", "zh"]) { assert.notEqual(tr(t, l), t, l + ": " + t); assert.doesNotMatch(tr(t, l), /OneDrive|Microsoft/, l + ": " + t); }
        assert.equal(tr(t, "vi"), t);
    }
    assert.equal(tr("Google Maps", "en"), "Google Maps");
});
test("Google's sign-in: a page, no code; the tray's own glyph while all is well; another drive's folder refused", () => {
    assert.deepEqual(S.fromStatus({ login: { url: "https://accounts.google.com/x", code: "" } }).login, { url: "https://accounts.google.com/x", code: "" });
    assert.equal(S.fromStatus({ login: {} }).login, null);
    assert.equal(S.tray(S.fromStatus({ state: "ok" }), "gdrive").icon, "add_to_drive");
    assert.equal(S.tray(S.fromStatus({ state: "ok" }), "onedrive").icon, "cloud_done");
    assert.equal(S.tray(S.fromStatus({ state: "need-login" }), "gdrive").icon, "account_circle_off");
    assert.match(S.mountDirProblem("/d/OneDrive/g", "/d/Google", 0, "/d/OneDrive"), /ổ đám mây khác/);
    assert.equal(S.mountDirProblem("/d/G2", "/d/Google", 0, "/d/OneDrive"), "");
    // (6.160.0: the project's app is built in — only a file of one's own that cannot be used is said)
    assert.deepEqual(S.notRunningReason({ reason: "no-client", dir: "/h/.config/hoangducdt/gdrive-client.json" }),
        { label: S.NOT_RUNNING["no-client"], args: ["/h/.config/hoangducdt/gdrive-client.json"] });
    assert.match(S.NOT_RUNNING["no-client"], /riêng.*ứng dụng có sẵn/);
});
test("CLIENT_COPY: only a Google application file of type Desktop app, for this user only", () => {
    const { spawnSync } = require("node:child_process");
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "gd-client-"));
    // (the daemon's own check, `client-check` — its cases in cmd/sell-onedrive TestClientCheck; here: its answer obeyed)
    fs.mkdirSync(path.join(d, "bin"));
    fs.writeFileSync(path.join(d, "bin/sell-onedrive"), '#!/bin/sh\n[ "$3" = client-check ] && grep -q \'^{"installed"\' "$4"\n', { mode: 0o755 });
    const copy = text => {
        fs.writeFileSync(path.join(d, "in.json"), text, { mode: 0o644 });
        return spawnSync("/bin/sh", ["-c", S.CLIENT_COPY, "sh", path.join(d, "in.json"), path.join(d, "cfg/gdrive-client.json")],
            { env: { PATH: path.join(d, "bin") + ":" + process.env.PATH } }).status;
    };
    try {
        assert.notEqual(copy('{"web":{"client_id":"x"}}'), 0);
        assert.ok(!fs.existsSync(path.join(d, "cfg/gdrive-client.json")));
        assert.equal(copy('{"installed":{"client_id":"x"}}'), 0);
        assert.equal(fs.statSync(path.join(d, "cfg/gdrive-client.json")).mode & 0o777, 0o600);
    } finally { fs.rmSync(d, { recursive: true }); }
});

test("audit 6.160.8 R1-16 / R3-H3: the tray card offers actions only with the drive connected and signed in", () => {
    const ids = (running, m) => S.trayActions(running, m).map(a => a.id);
    assert.deepEqual(ids(false, {}), ["settings"], "daemon not connected: only Settings");
    assert.deepEqual(ids(false, { state: "ok" }), ["settings"], "a model left from before it stopped");
    assert.deepEqual(ids(true, {}), ["settings"], "connected, no status yet");
    assert.deepEqual(ids(true, { state: "need-login" }), ["login"]);
    assert.deepEqual(ids(true, { state: "ok" }), ["open", "sync", "pause2", "pause8", "pause24"]);
    assert.deepEqual(ids(true, { state: "ok", paused: true }), ["open", "resume"]);
    assert.deepEqual(ids(true, { state: "ok", failed: [{}], deletesHeld: 3 }), ["confirmDeletes", "keepDeletes", "open", "retry", "pause2", "pause8", "pause24"]);
    assert.equal(S.trayActions(true, { state: "ok" })[2].hours, 2);
});

test("audit 6.160.8: the tray's own labels are translated", () => {
    const T = require("../lib/i18n.js");
    for (const a of S.trayActions(false, {}).concat(S.trayActions(true, { state: "ok", deletesHeld: 1 })))
        if (!a.brand) assert.ok(T.DICT[a.label], a.label);
});

test("audit 6.160.8 R3-H2: the tray is there with Google Drive alone (OneDrive off, no other icon)", () => {
    const q = require("fs").readFileSync(require("path").join(__dirname, "..", "modules/bar/Tray.qml"), "utf8");
    const shown = q.match(/readonly property bool shown: (.*)$/m)[1];
    assert.match(shown, /\boneDrive\.shown\b/);
    assert.match(shown, /\bgoogleDrive\.shown\b/);
});

test("audit 6.160.8 R1-18: the folder check says nothing (unchecked) for a folder it cannot read — never 0, empty", () => {
    const fs = require("fs"), os = require("os"), path = require("path"), { spawnSync } = require("child_process");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "dircheck-"));
    const run = dir => { const [c, ...a] = S.dirCheckCommand(dir); return spawnSync(c, a, { encoding: "utf8" }).stdout.split("\n")[0].trim(); };
    try {
        assert.equal(run(path.join(d, "new")), "-1");
        fs.mkdirSync(path.join(d, "empty"));
        assert.equal(run(path.join(d, "empty")), "0");
        fs.mkdirSync(path.join(d, "full/x"), { recursive: true });
        assert.equal(run(path.join(d, "full")), "1");
        fs.mkdirSync(path.join(d, "shut/x"), { recursive: true });
        fs.chmodSync(path.join(d, "shut"), 0);
        if (process.getuid() !== 0) assert.ok(isNaN(parseInt(run(path.join(d, "shut")), 10)), "unreadable taken for empty");
        // (audit 6.160.8 N6: a folder under one that can't be entered is not "not there yet")
        if (process.getuid() !== 0) assert.ok(isNaN(parseInt(run(path.join(d, "shut/new")), 10)), "EACCES taken for missing");
        fs.chmodSync(path.join(d, "shut"), 0o700);
        assert.equal(run(path.join(d, "a b")), "-1");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("audit 6.160.8 R1-18: the backup count says when it failed, and a count of another folder is not shown", () => {
    const fs = require("fs"), os = require("os"), path = require("path"), { spawnSync } = require("child_process");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "bcount-"));
    const run = dir => { const [c, ...a] = S.backupCountCommand(dir); return spawnSync(c, a, { encoding: "utf8" }).stdout; };
    try {
        fs.mkdirSync(path.join(d, "Ảnh/sub"), { recursive: true });
        fs.writeFileSync(path.join(d, "Ảnh/a"), "12345");
        fs.writeFileSync(path.join(d, "Ảnh/sub/b"), "1");
        const ok = S.backupCountOf(run(path.join(d, "Ảnh")), path.join(d, "Ảnh"));
        assert.equal(ok.files, 2);
        assert.ok(ok.bytes >= 6);
        assert.equal(S.backupCountOf(run(path.join(d, "Ảnh")), path.join(d, "Khác")), null, "another folder's: not this one's");
        fs.mkdirSync(path.join(d, "shut/x"), { recursive: true });
        fs.chmodSync(path.join(d, "shut"), 0);
        if (process.getuid() !== 0) assert.deepEqual(S.backupCountOf(run(path.join(d, "shut")), path.join(d, "shut")), { failed: true });
        fs.chmodSync(path.join(d, "shut"), 0o700);
        assert.deepEqual(S.backupCountOf(run(path.join(d, "none")), path.join(d, "none")), { failed: true });
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("audit 6.160.8 R1-15: the account owner's name comes shown without direction overrides", () => {
    assert.equal(S.fromStatus({ state: "ok", owner: "Mallory\u202e moc.elgoog" }).owner, "Mallory moc.elgoog");
});

test("audit 6.160.8 R1-13: Reinstall after a failed build turns on the drives the install chose, each in its folder", () => {
    assert.deepEqual(S.reinstallTargets({ onedrive: null, gdrive: null }), ["onedrive"], "an install from before the marker: OneDrive, as before");
    assert.deepEqual(S.reinstallTargets({ onedrive: null, gdrive: "" }), ["gdrive"], "Google only: OneDrive not turned on");
    assert.deepEqual(S.reinstallTargets({ onedrive: "/d/One", gdrive: "/d/G" }), ["onedrive", "gdrive"]);
    const fs = require("fs"), os = require("os"), path = require("path"), { spawnSync } = require("child_process");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "reinstall-"));
    try {
        const log = path.join(d, "log"), bin = path.join(d, "bin");
        fs.mkdirSync(bin);
        for (const c of ["sell-onedrive", "systemctl"]) fs.writeFileSync(path.join(bin, c), `#!/bin/sh\necho "${c} $*" >> "${log}"\n`, { mode: 0o755 });
        fs.writeFileSync(path.join(d, "build.sh"), `echo build >> "${log}"\n`);
        const pend = path.join(d, "pending");
        fs.writeFileSync(pend, "/d/Mây G\n");
        const go = argv => spawnSync(argv[0], argv.slice(1), { encoding: "utf8", env: { PATH: bin + ":" + process.env.PATH, HOME: d } });
        assert.equal(go(S.reinstallCommand(path.join(d, "build.sh"), "gdrive", "sell-gdrive.service", pend, "/d/Mây G")).status, 0);
        assert.equal(fs.readFileSync(log, "utf8"), "build\nsell-onedrive --account gdrive folder /d/Mây G\nsystemctl --user enable --now sell-gdrive.service\n");
        assert.throws(() => fs.readFileSync(pend), { code: "ENOENT" }, "the marker goes once on");
        fs.writeFileSync(log, "");
        fs.writeFileSync(path.join(d, "build.sh"), "exit 3\n");
        fs.writeFileSync(pend, "\n");
        assert.notEqual(go(S.reinstallCommand(path.join(d, "build.sh"), "gdrive", "sell-gdrive.service", pend, "")).status, 0);
        assert.equal(fs.readFileSync(log, "utf8"), "", "failed build: nothing turned on");
        assert.ok(fs.existsSync(pend), "failed: kept for the next try");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("audit 6.160.8 R1-17: Drive not granted is said as such after a sign-in, with what to do", () => {
    assert.match(S.loginMessage("scope"), /đánh dấu ô Google Drive/);
    assert.notEqual(S.loginMessage("scope"), S.loginMessage("failed"));
    assert.ok(require("../lib/i18n.js").DICT[S.loginMessage("scope")]);
});

// audit 6.160.8 R4-F1 / R4-F5: Google warns the project's app is not verified — the sign-in says how to go on;
// "signed in" is the token file only (the keyring asked every 8 s, and an entry left by a removed state taken
// for a sign-in)
test("audit 6.160.8 R4-F1: Google's sign-in says what to click past the unverified-app page; OneDrive's nothing", () => {
    const T = require("../lib/i18n.js");
    assert.match(S.loginNote("gdrive"), /Nâng cao/);
    assert.equal(S.loginNote("onedrive"), "");
    assert.ok(T.DICT[S.loginNote("gdrive")]);
    const N = require("../lib/nextsteps.js");
    const g = N.STEPS["sell-gdrive-login"];
    assert.match(g.desc, /Nâng cao/);
    assert.doesNotMatch(g.check, /secret-tool/);
    assert.match(g.check, /gdrive\/token\.json/);
});

test("audit 6.160.8 R3-M3: turning a drive off with a daemon of before accounts still points the folders back", () => {
    const { spawnSync } = require("node:child_process");
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "od-off-"));
    try {
        const log = path.join(d, "log"), bin = path.join(d, "bin");
        fs.mkdirSync(bin);
        // a binary of before: no --account, `unbackup` alone
        fs.writeFileSync(path.join(bin, "sell-onedrive"), `#!/bin/sh\n[ "$1" = --account ] && exit 2\necho "unbackup $*" >> "${log}"\n`, { mode: 0o755 });
        fs.writeFileSync(path.join(bin, "systemctl"), `#!/bin/sh\necho "systemctl $*" >> "${log}"\n`, { mode: 0o755 });
        const off = account => spawnSync(...(c => [c[0], c.slice(1)])(S.disableCommand("sell-" + account + ".service", account)),
            { encoding: "utf8", env: { PATH: bin + ":/usr/bin:/bin", HOME: d } });
        assert.equal(off("onedrive").status, 0);
        assert.equal(fs.readFileSync(log, "utf8"), "unbackup unbackup\nsystemctl --user disable --now sell-onedrive.service\n");
        fs.writeFileSync(log, "");
        // folders not given back (Google needs --account): not turned off, said
        assert.notEqual(off("gdrive").status, 0);
        assert.equal(fs.readFileSync(log, "utf8"), "");
    } finally { fs.rmSync(d, { recursive: true }); }
});

// audit 6.160.8 R3c-H1: a session without ~/.local/bin on its PATH — the copy called a bare `sell-onedrive`
// (127) and Settings said the file was wrong. Found as every other command finds it; a missing daemon said so.
test("CLIENT_COPY: works without ~/.local/bin on PATH; a missing daemon is not a bad file", () => {
    const { spawnSync } = require("node:child_process");
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "gd-home-"));
    const run = () => spawnSync("/bin/sh", ["-c", S.CLIENT_COPY, "sh", path.join(home, "in.json"), path.join(home, "cfg/gdrive-client.json")],
        { env: { HOME: home, PATH: "/usr/bin:/bin" } }).status;
    try {
        fs.writeFileSync(path.join(home, "in.json"), '{"installed":{"client_id":"x"}}');
        const code = run();
        assert.equal(code, 127);
        assert.doesNotMatch(S.clientCopyMessage(code), /Desktop app/);
        assert.match(S.clientCopyMessage(1), /Desktop app/);
        fs.mkdirSync(path.join(home, ".local/bin"), { recursive: true });
        fs.writeFileSync(path.join(home, ".local/bin/sell-onedrive"), '#!/bin/sh\n[ "$3" = client-check ]\n', { mode: 0o755 });
        assert.equal(run(), 0);
        assert.equal(fs.statSync(path.join(home, "cfg/gdrive-client.json")).mode & 0o777, 0o600);
    } finally { fs.rmSync(home, { recursive: true }); }
});

// audit 6.160.8 N1 (the shell's part): a folder for this drive inside where the other drive keeps its data —
// its real store (left at its old place: space / failed), its default one under the state folder — was taken:
// moving that store then copied / removed through this drive's mount (21 OneDrive files deleted in the cloud).
// R3b-L1: the same folder through a link was taken for both drives (names compared, not folders).
test("mountDirProblem: never inside the other drive's data, nor the same folder through a link", () => {
    const stores = ["/home/u/.local/state/hoangducdt/gdrive", "/mnt/data/.GoogleDrive-data"];
    assert.match(S.mountDirProblem("/home/u/.local/state/hoangducdt/gdrive/files/X", "/home/u/OneDrive", -1, "/home/u/GoogleDrive", { stores }), /dữ liệu của ổ đám mây khác/);
    assert.match(S.mountDirProblem("/mnt/data/.GoogleDrive-data/sub", "/home/u/OneDrive", -1, "/home/u/GoogleDrive", { stores }), /dữ liệu của ổ đám mây khác/);
    assert.match(S.mountDirProblem("/home/u/.local/state", "/home/u/OneDrive", 1, "", { stores }), /dữ liệu của ổ đám mây khác/);
    assert.equal(S.mountDirProblem("/mnt/data/OneDrive", "/home/u/OneDrive", -1, "/home/u/GoogleDrive", { stores }), "");
    // ~/Data -> /mnt/data: ~/Data/GoogleDrive is the other drive's folder by another name
    assert.match(S.mountDirProblem("/home/u/Data/GoogleDrive/x", "/home/u/OneDrive", -1, "/mnt/data/GoogleDrive", { real: "/mnt/data/GoogleDrive/x" }), /ổ đám mây khác/);
    // the check prints the folder as it really is too
    const { spawnSync } = require("node:child_process");
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "dircheck-"));
    try {
        fs.mkdirSync(path.join(d, "real"));
        fs.symlinkSync(path.join(d, "real"), path.join(d, "link"));
        const out = spawnSync(S.dirCheckCommand(path.join(d, "link/new"))[0], S.dirCheckCommand(path.join(d, "link/new")).slice(1), { encoding: "utf8" }).stdout;
        assert.deepEqual(S.dirCheckOf(out), { entries: -1, real: path.join(d, "real/new"), inside: "" });
    } finally { fs.rmSync(d, { recursive: true }); }
});

// audit 6.160.8 R3b-M1: a FileView whose folder was not there when the shell started never saw its file
// (start-error.json, install-pending, build-error): Settings said "not running" with no reason until a
// reload. The folders made first, then each FileView read again.
test("CloudDrive.qml: the folders its files are watched in are made, then the files read again", () => {
    const q = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/CloudDrive.qml"), "utf8");
    const made = q.match(/id: watchDirs[\s\S]*?\n {4}\}/);
    assert.ok(made, "a Process making the folders");
    assert.match(made[0], /mkdir", "-p"/);
    assert.match(made[0], /Paths\.stateDir \+ "\/" \+ root\.account/);
    assert.match(made[0], /Paths\.dataHome \+ "\/hoangducdt\/onedrive"/);
    for (const id of ["startErrFile", "buildErrFile", "pendingView"]) {
        assert.match(q, new RegExp(`id: ${id}\\b`));
        assert.match(made[0], new RegExp(`${id}\\.reload\\(\\)`));
    }
});

// audit 6.160.8 N4: two setOption at once — the second read the file before the first was written, and its
// callback replaced the first's: one key lost, one restart not made. Saves go one after another now.
test("saveQueue: a save waits for the one being written; a failed one drops those after it", () => {
    const q = S.saveQueue(), ran = [];
    let file = "{}";
    const set = (k, v) => () => { ran.push(k); file = S.mergeOption(file, k, v); };
    q.submit(set("a", 1));
    q.submit(set("b", 2));
    assert.deepEqual(ran, ["a"], "the second waits");
    q.done(true);
    assert.deepEqual(ran, ["a", "b"]);
    q.done(true);
    assert.deepEqual(JSON.parse(file), { a: 1, b: 2 });
    q.submit(set("c", 3)); q.submit(set("d", 4));
    q.done(false);
    assert.deepEqual(ran, ["a", "b", "c"], "after a failed write the rest are not written");
    q.submit(set("e", 5));
    assert.deepEqual(ran, ["a", "b", "c", "e"], "free again");
});

// audit 6.160.8 R3b-L2: a socket file left by a daemon that died: the probe found it, the connect failed and
// Qt logged a WARN every 60 s. A socket that refused once is tried again only once it is a new one.
test("sockProbe: a socket that refused is not tried again until the daemon makes a new one", () => {
    const { spawnSync } = require("node:child_process");
    const argv = S.sockProbeCommand("/nonexistent.sock");
    const out = spawnSync(argv[0], argv.slice(1), { encoding: "utf8" });
    assert.notEqual(out.status, 0, "no socket: no answer");
    assert.deepEqual(S.sockProbeOf("123:456\n", ""), { connect: true, id: "123:456" });
    assert.deepEqual(S.sockProbeOf("123:456\n", "123:456"), { connect: false, id: "123:456" }, "the dead one again");
    assert.deepEqual(S.sockProbeOf("124:470\n", "123:456"), { connect: true, id: "124:470" }, "a new daemon's");
    assert.deepEqual(S.sockProbeOf("", ""), { connect: false, id: "" });
});

// audit 6.160.8.10 F4: the daemon refuses a folder inside a drive's data ("inside"): said as such
test("notRunningReason: a folder inside a cloud drive's data has its own words", () => {
    const r = S.notRunningReason({ reason: "inside", dir: "/m/x" });
    assert.match(r.label, /dữ liệu của một ổ đám mây/);
    assert.deepEqual(r.args, ["/m/x"]);
});

// audit 6.160.8.10 F5: Settings took folders the daemon then refused at its start: inside the other drive's
// data while it moves (".part"), at its old place while it is stopped, inside this drive's own — any folder
// under one marked as a drive's data (.sell-place, as the daemon's place.InsideContents) is refused here too.
test("dirCheckCommand: says the drive data a folder is inside; mountDirProblem refuses it", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "inside-"));
    try {
        const run = p => { const [c, ...a] = S.dirCheckCommand(p); return S.dirCheckOf(spawnSync(c, a, { encoding: "utf8" }).stdout); };
        for (const store of ["GoogleDrive-data.part", ".OneDrive-data"]) {
            fs.mkdirSync(path.join(d, store, "files"), { recursive: true });
            fs.writeFileSync(path.join(d, store, ".sell-place"), "gdrive:x\n");
            const c = run(path.join(d, store, "files", "new"));
            assert.equal(c.inside, path.join(d, store), store);
            assert.match(S.mountDirProblem(path.join(d, store, "files", "new"), "/home/u/OneDrive", c.entries, "", { real: c.real, inside: c.inside }), /dữ liệu của một ổ đám mây/);
        }
        fs.symlinkSync(path.join(d, ".OneDrive-data"), path.join(d, "link"));
        assert.ok([path.join(d, "link"), path.join(d, ".OneDrive-data")].includes(run(path.join(d, "link", "x")).inside), "through a link");
        fs.mkdirSync(path.join(d, "free"));
        assert.equal(run(path.join(d, "free", "x")).inside, "");
        assert.equal(S.mountDirProblem(path.join(d, "free", "x"), "/home/u/OneDrive", -1, "", { inside: "" }), "");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

// audit 6.160.8.10 F6: the folder picked kept as it really is (the check's realpath), not a link's name
test("CloudDrive.qml: the folder kept is the one it really is", () => {
    const q = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/CloudDrive.qml"), "utf8");
    assert.match(q, /const keep = real && real\[0\] === "\/" \? real : d;/);
    assert.match(q, /setOption\("mountDir", keep\)/);
});
