// 6.122: the focused window's working directory (lib/wincwd.js)
const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../lib/wincwd.js");

// `ps -eo pid=,ppid=,etimes=,comm=`
const PS = `      1       0  9000 systemd
   1500       1  5000 kitty
   1510    1500  4900 fish
   1520    1500   300 fish
   1530    1520   200 nvim
   1540    1510  4000 bash
   1600       1  1000 code
   1610    1600   900 code
   1700       1   100 kitty
   1710    1700    50 zsh
   1711    1710    40 zsh
garbage line
`;

test("pick: the newest shell under the window's process (any depth)", () => {
    assert.equal(W.pick(PS, 1500), 1520);      // fish 1520 (300 s) is newer than fish 1510 and bash 1540
    assert.equal(W.pick(PS, 1700), 1711);      // the inner zsh (newest)
});
test("pick: no shell under it → the window's own process; unknown pid → null", () => {
    assert.equal(W.pick(PS, 1600), 1600);
    assert.equal(W.pick(PS, 4242), null);
    assert.equal(W.pick("", 1500), null);
    assert.equal(W.pick(PS, 0), null);
});

test("here: the terminal started in the folder (one argument, whatever its characters)", () => {
    const a = W.here("/home/u/my dir/$x;'q", "kitty");
    assert.deepEqual(a.slice(0, 3), ["sh", "-c", 'cd -- "$1" 2>/dev/null || cd; exec "$2"']);   // (a folder gone: home)
    assert.equal(a[4], "/home/u/my dir/$x;'q");
    assert.equal(a[5], "kitty");
    assert.equal(W.here("", "foot")[4], "");
});
