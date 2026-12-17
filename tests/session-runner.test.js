"use strict";
// Session runner (6.124.2): typed in the launcher's plain search, a session action's name — Vietnamese
// (with or without its marks), English, or the usual command — shows that action at the top.
const test = require("node:test");
const assert = require("node:assert");
const S = require("../lib/session.js");

const ALL = ["lock", "poweroff", "reboot", "suspend", "logout", "switch", "hibernate", "hybrid", "firmware"];

test("runnerMatch: Vietnamese with or without marks, English, commands; word starts", () => {
    assert.deepEqual(S.runnerMatch("tắt máy", ALL), ["poweroff"]);
    assert.deepEqual(S.runnerMatch("tat may", ALL), ["poweroff"]);
    assert.deepEqual(S.runnerMatch("shutdown", ALL), ["poweroff"]);
    assert.deepEqual(S.runnerMatch("Reboot", ALL), ["reboot"]);
    assert.deepEqual(S.runnerMatch("restart", ALL), ["reboot"]);
    assert.deepEqual(S.runnerMatch("khởi động", ALL), ["reboot"]);
    assert.deepEqual(S.runnerMatch("lock", ALL), ["lock"]);
    assert.deepEqual(S.runnerMatch("khoá", ALL), ["lock"]);
    assert.deepEqual(S.runnerMatch("log out", ALL), ["logout"]);
    assert.deepEqual(S.runnerMatch("switch", ALL), ["switch"]);
    assert.deepEqual(S.runnerMatch("chuyển người", ALL), ["switch"]);
    assert.deepEqual(S.runnerMatch("ngủ", ALL), ["suspend", "hibernate", "hybrid"]);
    assert.deepEqual(S.runnerMatch("sleep", ALL), ["suspend", "hybrid"]);
    assert.deepEqual(S.runnerMatch("uefi", ALL), ["firmware"]);
});

test("runnerMatch: only actions this machine has; too short or unrelated → nothing", () => {
    assert.deepEqual(S.runnerMatch("ngủ", ["lock", "suspend"]), ["suspend"]);
    assert.deepEqual(S.runnerMatch("switch", ["lock"]), []);
    assert.deepEqual(S.runnerMatch("lo", ALL), []);
    assert.deepEqual(S.runnerMatch("", ALL), []);
    assert.deepEqual(S.runnerMatch("firefox", ALL), []);
    assert.deepEqual(S.runnerMatch("tat may tinh bang", ALL), [], "more words than the name");
});

test("needsConfirm: what can't be undone asks for a second Enter", () => {
    for (const id of ["poweroff", "reboot", "logout", "firmware"]) assert.equal(S.needsConfirm(id), true, id);
    for (const id of ["lock", "suspend", "switch", "hibernate", "hybrid"]) assert.equal(S.needsConfirm(id), false, id);
});
