// 6.7: Do not disturb for a while — 15 min, 1 hour, or until the morning — then it turns itself off.
process.env.TZ = "Asia/Ho_Chi_Minh";
const test = require("node:test");
const assert = require("node:assert/strict");
const Nf = require("../lib/notifs.js");

const at = (s) => new Date(s + "+07:00").getTime();

test("dndUntil: minutes from now; 0 / bad = no limit", () => {
    assert.equal(Nf.dndUntil(15, at("2026-12-15T10:00:00"), "07:00"), at("2026-12-15T10:15:00"));
    assert.equal(Nf.dndUntil(60, at("2026-12-15T10:00:00"), "07:00"), at("2026-12-15T11:00:00"));
    assert.equal(Nf.dndUntil(0, at("2026-12-15T10:00:00"), "07:00"), 0);
    assert.equal(Nf.dndUntil("x", at("2026-12-15T10:00:00"), "07:00"), 0);
});

test("dndUntil morning: the next time the morning comes (quiet hours' end, else 07:00)", () => {
    assert.equal(Nf.dndUntil("morning", at("2026-12-15T22:30:00"), "07:00"), at("2026-12-16T07:00:00"));
    assert.equal(Nf.dndUntil("morning", at("2026-12-16T02:00:00"), "06:30"), at("2026-12-16T06:30:00"));
    assert.equal(Nf.dndUntil("morning", at("2026-12-16T09:00:00"), "bad"), at("2026-12-17T07:00:00"));
});

test("dndNext: the DND tile's side button steps 15 min → 1 h → morning → back to 15 min", () => {
    assert.equal(Nf.dndNext(""), 15);
    assert.equal(Nf.dndNext(15), 60);
    assert.equal(Nf.dndNext(60), "morning");
    assert.equal(Nf.dndNext("morning"), 15);
});

test("bell (6.20): the bar's notification chip — off while DND, a dot when some are waiting", () => {
    const N = require("../lib/notifs.js");
    assert.deepEqual(N.bell(true, 3), { icon: "notifications_off", text: "3" });
    assert.deepEqual(N.bell(false, 0), { icon: "notifications", text: "" });
    assert.deepEqual(N.bell(false, 12), { icon: "notifications_unread", text: "12" });
    assert.deepEqual(N.bell(false, 150), { icon: "notifications_unread", text: "99+" });
});
