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
    assert.strictEqual(S.stateInfo("").label, "Daemon không chạy");
    assert.strictEqual(S.stateInfo("weird").label, "Lỗi");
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
