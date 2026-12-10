const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../lib/rfkill.js");

const J = devs => JSON.stringify({ rfkilldevices: devs });
const d = (type, soft, hard = "unblocked") => ({ id: 0, type, device: type, soft, hard });

test("rfkill: airplane = every radio blocked (soft or hard); hard-blocked ones counted; junk = no radios", () => {
    assert.deepEqual(R.parse(J([d("bluetooth", "unblocked"), d("wlan", "unblocked")])), { radios: 2, airplane: false, hard: 0 });
    assert.deepEqual(R.parse(J([d("bluetooth", "blocked"), d("wlan", "blocked")])), { radios: 2, airplane: true, hard: 0 });
    assert.deepEqual(R.parse(J([d("bluetooth", "blocked"), d("wlan", "unblocked")])), { radios: 2, airplane: false, hard: 0 });
    assert.deepEqual(R.parse(J([d("wlan", "unblocked", "blocked")])), { radios: 1, airplane: true, hard: 1 });
    assert.deepEqual(R.parse(""), { radios: 0, airplane: false, hard: 0 });
    assert.deepEqual(R.parse("{not json"), { radios: 0, airplane: false, hard: 0 });
});

test("rfkill: the command to switch — fixed argv, no shell", () => {
    assert.deepEqual(R.toggleArgv(false), ["rfkill", "block", "all"]);
    assert.deepEqual(R.toggleArgv(true), ["rfkill", "unblock", "all"]);
});
