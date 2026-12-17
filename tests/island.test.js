"use strict";
// Notch / Dynamic Island bar (6.132): the centre group of a horizontal bar hangs from the screen edge
// (notch) or floats as a pill (island), whatever the style (6.132.1).
const test = require("node:test");
const assert = require("node:assert");
const I = require("../lib/island.js");

test("normalize: off / notch / island; anything else is off", () => {
    assert.deepEqual(I.MODES, ["off", "notch", "island"]);
    for (const m of I.MODES) assert.equal(I.normalize(m), m);
    for (const m of [undefined, null, "", "x", 3, "Notch"]) assert.equal(I.normalize(m), "off");
});

test("shapeOf: attached / pill / '' (as the style) for the centre group only", () => {
    const o = { vertical: false, framed: false, separate: true };
    assert.equal(I.shapeOf("notch", Object.assign({ styleAttached: false }, o)), "attached");
    assert.equal(I.shapeOf("notch", Object.assign({ styleAttached: true }, o)), "attached");
    assert.equal(I.shapeOf("island", Object.assign({ styleAttached: true }, o)), "pill");
    assert.equal(I.shapeOf("island", Object.assign({ styleAttached: false }, o)), "pill");
    assert.equal(I.shapeOf("off", Object.assign({ styleAttached: true }, o)), "");
});

test("shapeOf: a vertical bar, the screen frame or one continuous bar keep the style", () => {
    for (const bad of [{ vertical: true }, { framed: true }, { separate: false }]) {
        const o = Object.assign({ vertical: false, framed: false, separate: true, styleAttached: false }, bad);
        assert.equal(I.shapeOf("notch", o), "", JSON.stringify(bad));
        assert.equal(I.shapeOf("island", o), "", JSON.stringify(bad));
    }
});

test("active: the island behaviour (6.132.2) only where a shape applies", () => {
    const o = { vertical: false, framed: false, separate: true, styleAttached: false };
    assert.equal(I.active("notch", o), true);
    assert.equal(I.active("off", o), false);
    assert.equal(I.active("island", Object.assign({}, o, { vertical: true })), false);
});

// 6.132.2: what the island shows for a moment — a queue by priority, one at a time
test("push: same key replaces, higher priority first, at most MAX_QUEUE", () => {
    let st = I.empty();
    st = I.push(st, { kind: "track", key: "t", title: "A" }, 0);
    st = I.push(st, { kind: "notif", key: "n1", title: "N1" }, 0);
    st = I.push(st, { kind: "track", key: "t", title: "B" }, 0);
    assert.deepEqual(st.queue.map(x => x.title), ["N1", "B"]);
    for (let i = 0; i < 10; i++) st = I.push(st, { kind: "notif", key: "x" + i, title: "x" + i }, 0);
    assert.equal(st.queue.length, I.MAX_QUEUE);
    assert.equal(I.push(st, { kind: "what", key: "w" }, 0), st);   // unknown kind: unchanged
});

test("step: the head shows for its kind's time, then the next; a higher priority cuts in", () => {
    let st = I.push(I.empty(), { kind: "track", key: "t", title: "Song" }, 0);
    st = I.push(st, { kind: "charge", key: "c", title: "Charging" }, 0);
    st = I.step(st, 0);
    assert.equal(st.cur.title, "Song");
    assert.equal(st.until, I.KINDS.track.ms);
    assert.equal(I.step(st, 100).cur.title, "Song");
    st = I.step(st, I.KINDS.track.ms);
    assert.equal(st.cur.title, "Charging");
    st = I.push(st, { kind: "record", key: "r", title: "Rec" }, 500 + I.KINDS.track.ms);
    st = I.step(st, 500 + I.KINDS.track.ms);
    assert.equal(st.cur.title, "Rec");
    st = I.step(st, 10 ** 9);
    st = I.step(st, 10 ** 9 + 1);
    assert.equal(st.cur, null);
    assert.deepEqual(st.queue, []);
});

test("step: the same key arriving while shown refreshes it in place (a new text, a longer time)", () => {
    let st = I.step(I.push(I.empty(), { kind: "notif", key: "n", title: "1" }, 0), 0);
    st = I.step(I.push(st, { kind: "notif", key: "n", title: "2" }, 1000), 1000);
    assert.equal(st.cur.title, "2");
    assert.equal(st.until, 1000 + I.KINDS.notif.ms);
});

test("trackItem / chargeItem / recordItem: rows with icon, title, subtitle; nothing to say → null", () => {
    assert.deepEqual(I.trackItem("Song", "Artist", "spotify"), { kind: "track", key: "track", icon: "music_note", title: "Song", sub: "Artist", app: "spotify" });
    assert.equal(I.trackItem("", "Artist"), null);
    assert.equal(I.chargeItem(true, 42).title, "Đang sạc");
    assert.equal(I.chargeItem(true, 42).sub, "42%");
    assert.equal(I.chargeItem(false, 42).title, "Đã rút sạc");
    assert.equal(I.recordItem(true).icon, "radio_button_checked");
    assert.equal(I.recordItem(false).title, "Đã dừng ghi màn hình");
});

test("notifItem: summary as title, the first line of the body (tags stripped) under it", () => {
    const n = I.notifItem(7, "Mail", "New mail", "<b>From</b> Bob\nsecond line", "");
    assert.equal(n.key, "notif:7");
    assert.equal(n.title, "New mail");
    assert.equal(n.sub, "From Bob");
    assert.equal(I.notifItem(8, "Mail", "", "only body", "").title, "Mail");
});

test("notifItem: no angle bracket survives the tag stripping (nested / broken tags)", () => {
    for (const b of ["<scr<script>ipt>alert(1)", "a <b>c</b> d", "x < y > z", "<<b>>"]) {
        const n = I.notifItem(1, "App", "S", b, "");
        assert.ok(!/[<>]/.test(n.sub), n.sub);
    }
});
