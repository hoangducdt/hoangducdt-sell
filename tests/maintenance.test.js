// Settings → About → Bảo trì: update / restore (the dotfiles installer, in a terminal) and restart the
// shell. lib/maintenance.js: what the probe script printed, the runs newest first, the commands.
const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../lib/maintenance.js");

test("maintenance: the probe output → the installer's place and the runs that can be undone, newest first", () => {
    const s = M.parse("dot\t/home/u/dotfiles\nrun\t20261201-090000\nrun\t20261203-101530\nrun\tnot-a-run\nrun\t20261202-235959\n");
    assert.equal(s.dot, "/home/u/dotfiles");
    assert.deepEqual(s.runs.map(r => r.id), ["20261203-101530", "20261202-235959", "20261201-090000"]);
    assert.equal(s.runs[0].label, "03/12/2026 10:15");
    assert.deepEqual(M.parse(""), { dot: "", runs: [] });
});

test("maintenance: the commands run in a terminal that stays open; values are arguments, never shell text", () => {
    const u = M.updateCmd("kitty", "/home/u/dot files", "Enter");
    assert.equal(u[0], "kitty");
    assert.equal(u[1], "sh");
    assert.ok(u.includes("/home/u/dot files/install.sh"), "the path is one argument");
    assert.ok(u.includes("--update"));
    assert.doesNotMatch(u[3], /dot files/, "not inside the script text");
    const r = M.restoreCmd("kitty", "/d", "20261203-101530", true, "Enter");
    assert.deepEqual(r.slice(-4), ["/d/install.sh", "--restore", "20261203-101530", "--dry-run"]);
    assert.ok(!M.restoreCmd("kitty", "/d", "20261203-101530", false, "Enter").includes("--dry-run"));
    assert.throws(() => M.restoreCmd("kitty", "/d", "x; rm -rf ~", false, "Enter"));
    // in the shell's language (the terminal's $LANG may differ); an unknown one is left out
    assert.deepEqual(M.restoreCmd("kitty", "/d", "20261203-101530", true, "Enter", "vi").slice(-6), ["/d/install.sh", "--lang", "vi", "--restore", "20261203-101530", "--dry-run"]);
    assert.ok(M.updateCmd("kitty", "/d", "Enter", "zh").includes("zh"));
    assert.ok(!M.updateCmd("kitty", "/d", "Enter", "fr").includes("--lang"));
});

test("maintenance: restart goes through niri (the new shell gets the session's environment, outlives this one)", () => {
    const c = M.restartCmd("hoangducdt", "/opt/sell");
    assert.deepEqual(c.slice(0, 5), ["niri", "msg", "action", "spawn", "--"]);
    assert.match(c.join(" "), /qs -c "\$1" kill[\s\S]*exec "\$2" -c "\$1"/);
    assert.deepEqual(c.slice(-2), ["hoangducdt", "/opt/sell/scripts/run.sh"]);
});
