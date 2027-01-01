const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../lib/login-manager.js");

test("the status of login-ctl becomes one state", () => {
    const st = (t, here = 1) => M.stateOf(M.parseStatus(t), here);
    assert.equal(st("version=0\non=0\n"), "absent");
    assert.equal(st(""), "absent");
    assert.equal(st("version=1\non=0\nrunning=0"), "off");
    assert.equal(st("version=1\non=1\nrunning=0"), "onNext");
    assert.equal(st("version=1\non=1\nrunning=1"), "on");
    assert.equal(st("version=1\non=0\nrunning=1"), "offNext");
    assert.equal(st("version=1\non=1\nrunning=1", 2), "outdated");
    assert.equal(st("version=1\nbroken=2\non=1", 2), "reverted");
    const a = "a".repeat(64), b = "b".repeat(64);
    assert.equal(st(`version=1\non=1\nrunning=1\ncontent=${a}\nwant=${b}`), "outdated", "the same number, other files");
    assert.equal(st(`version=1\non=1\nrunning=1\ncontent=${a}\nwant=${a}`), "on");
    assert.equal(st(`version=2\non=1\nrunning=1\ncontent=${a}\nwant=${b}`), "on", "never an older one");
    assert.equal(M.parseStatus("autologin=an\n").autologin, "an");
    assert.deepEqual(["byhand=1", "byhand=0", ""].map(t => M.parseStatus(t).byhand), [true, false, false]);
});

test("a command that worked but warned still says so, except what the state already tells", () => {
    assert.equal(M.warning("Removed '/etc/x'.\nlogin-ctl: could not note that it was turned off; an update may turn it on again\n"), "could not note that it was turned off; an update may turn it on again");
    assert.equal(M.warning("login-ctl: no other login manager here, the next start has a text sign-in\n"), "");
    assert.equal(M.warning("Removed '/etc/x'.\n"), "");
});

test("actions: removing only when it is off and not running", () => {
    const a = (t, here = 1) => { const s = M.parseStatus(t); return M.actions(M.stateOf(s, here), s); };
    assert.deepEqual(a(""), ["install"]);
    assert.deepEqual(a("version=1\nrunning=0\non=0"), ["look", "on", "remove"]);
    assert.deepEqual(a("version=1\nrunning=1\non=0"), ["look", "on"]);
    assert.deepEqual(a("version=2\nprevious=1\nrunning=1\non=1", 2), ["look", "previous", "off"]);
    assert.deepEqual(a("version=1\nbroken=2\nrunning=1\non=1", 2), ["install", "look", "off"]);
});

test("only plain keyboard values and background names go to the root helper", () => {
    assert.equal(M.keyboardLines({ layout: "us,vn", variant: "a b", options: "grp:alt_shift_toggle" }, true), "layout=us,vn\noptions=grp:alt_shift_toggle\nnumlock=1");
    assert.equal(M.keyboardLines(undefined, false), "");
    assert.equal(M.backgroundName("background.JPG"), "background.jpg");
    assert.equal(M.backgroundName("background.a/b"), "");
    assert.deepEqual(["/usr/share/wayland-sessions/niri", "", "a b", "sell-safe"].map(M.sessionId), ["niri", "niri", "niri", "sell-safe"]);
});
