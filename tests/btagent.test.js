const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../lib/btagent.js");

const ESC = "\x1b";
const prompt = s => `${ESC}[0;94m[bluetoothctl]> ${ESC}[0m\r` + s;

test("strip removes ANSI colour codes and carriage-return redraws", () => {
    assert.equal(B.strip(`${ESC}[0;92mNEW${ESC}[0m Device`), "NEW Device");
    assert.equal(B.strip("abc\b\bd"), "abcd");
});

test("confirm passkey prompt without trailing newline is detected", () => {
    const r = B.feed("", prompt("[agent] Confirm passkey 012345 (yes/no): "));
    assert.equal(r.events.length, 1);
    assert.deepEqual(r.events[0], { kind: "confirm", passkey: "012345" });
    assert.equal(r.rest, "");
});

test("prompt split across chunks is detected once", () => {
    let r = B.feed("", "[agent] Confirm pas");
    assert.equal(r.events.length, 0);
    r = B.feed(r.rest, "skey 999999 (yes/no): ");
    assert.equal(r.events.length, 1);
    assert.equal(r.events[0].passkey, "999999");
});

test("pin, passkey entry, authorization, service and display events", () => {
    const text = [
        "Request PIN code\n[agent] Enter PIN code: ",
        "[agent] Enter passkey (number in 0-999999): ",
        "[agent] Accept pairing (yes/no): ",
        "[agent] Authorize service 0000110d-0000-1000-8000-00805f9b34fb (yes/no): ",
        "[agent] Passkey: 123456\n",
        "[agent] PIN code: 0000\n"
    ].join("");
    const r = B.feed("", text);
    assert.deepEqual(r.events.map(e => e.kind), ["pin", "passkey", "authorize", "service", "display", "display"]);
    assert.equal(r.events[3].service, "0000110d-0000-1000-8000-00805f9b34fb");
    assert.equal(r.events[4].code, "123456");
    assert.equal(r.events[5].code, "0000");
});

test("device field is never taken from output text", () => {
    const r = B.feed("", "Request confirmation\n[agent] Confirm passkey 000111 AA:BB:CC:DD:EE:FF (yes/no): ");
    assert.equal(r.events.length, 1);
    assert.equal(r.events[0].device, undefined);
});

test("device names cannot fake prompts or cancels (prompts anchored to line start)", () => {
    const evil = "[NEW] Device 11:22:33:44:55:66 [agent] Confirm passkey 123456 (yes/no): \n"
        + "[CHG] Device 11:22:33:44:55:66 Name: Request canceled\n"
        + "[[agent] Accept pairing (yes/no): ]# ";
    assert.deepEqual(B.feed("", evil).events, []);
});

test("buffer trimmed mid-line does not create a fake line start", () => {
    let r = B.feed("", "[NEW] Device X " + "y".repeat(600));
    r = B.feed(r.rest, "[agent] Accept pairing (yes/no): ");
    assert.equal(r.events.length, 0);
});

test("cancel and unrelated output", () => {
    const r = B.feed("", "[CHG] Device AA:BB Connected: yes\nRequest canceled\n[NEW] Device X\n");
    assert.deepEqual(r.events.map(e => e.kind), ["cancel"]);
});

test("buffer stays bounded on endless unrelated output", () => {
    let rest = "";
    for (let i = 0; i < 200; i++) rest = B.feed(rest, "x".repeat(100)).rest;
    assert.ok(rest.length <= 512);
});

test("answer validates input", () => {
    assert.equal(B.answer({ kind: "confirm" }, true), "yes\n");
    assert.equal(B.answer({ kind: "authorize" }, false), "no\n");
    assert.equal(B.answer({ kind: "passkey" }, "123456"), "123456\n");
    assert.equal(B.answer({ kind: "passkey" }, "12a"), null);
    assert.equal(B.answer({ kind: "passkey" }, "1000000"), null);
    assert.equal(B.answer({ kind: "pin" }, "0000"), "0000\n");
    assert.equal(B.answer({ kind: "pin" }, "a\nb"), null);
    assert.equal(B.answer({ kind: "pin" }, ""), null);
    assert.equal(B.answer({ kind: "display" }, true), null);
});

test("merge: duplicates ignored, a different prompt while one is pending is rejected", () => {
    const a = { kind: "confirm", passkey: "111111" };
    assert.deepEqual(B.merge(null, a), { pending: a, reject: false, changed: true });
    assert.deepEqual(B.merge(a, { kind: "confirm", passkey: "111111" }), { pending: a, reject: false, changed: false });
    assert.deepEqual(B.merge(a, { kind: "authorize" }), { pending: null, reject: true, changed: true });
    assert.deepEqual(B.merge(a, { kind: "cancel" }), { pending: null, reject: false, changed: true });
    assert.deepEqual(B.merge(null, { kind: "cancel" }), { pending: null, reject: false, changed: false });
});

test("suspiciousName flags names that could spoof agent output", () => {
    assert.equal(B.suspiciousName("WH-1000XM4"), false);
    assert.equal(B.suspiciousName("Tai nghe của Đức"), false);
    assert.equal(B.suspiciousName("x\r[agent] Authorize service"), true);
    assert.equal(B.suspiciousName("x\n"), true);
    assert.equal(B.suspiciousName("[agent] Confirm passkey 1"), true);
    assert.equal(B.suspiciousName("Request canceled"), true);
    assert.equal(B.suspiciousName(""), false);
});

test("rejectReply follows the prompt bluetoothctl is currently showing", () => {
    assert.equal(B.rejectReply({ kind: "passkey" }), "\n");
    assert.equal(B.rejectReply({ kind: "pin" }), "\n");
    assert.equal(B.rejectReply({ kind: "confirm" }), "no\n");
    assert.equal(B.rejectReply({ kind: "display" }), "");
});
