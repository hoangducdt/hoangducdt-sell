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
    const moving = { transfers: [{ path: "/m/a.bin", kind: "upload", done: 512, total: 1024 }], queue: { upload: 3 }, quota: { total: 1000, used: 950 } };
    let c = S.tray(S.fromStatus(Object.assign({ state: "syncing" }, moving)));
    assert.equal(c.icon, "cloud_sync");
    assert.equal(c.error, false);
    assert.equal(c.text, "3");
    assert.equal(c.rows.length, 2);
    assert.equal(c.rows[0].label, "Dung lượng");
    assert.equal(c.rows[0].level, "warn");
    assert.deepEqual(c.rows[1], { label: "a.bin", value: "512 B / 1.0 KiB", progress: 0.5, level: "ok", upload: true, file: true });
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
