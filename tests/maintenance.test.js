const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../lib/maintenance.js");

test("maintenance: the probe output → the installer's place and the runs that can be undone, newest first", () => {
    const s = M.parse("dot\t/home/u/dotfiles\nrun\t20261201-090000\nrun\t20261203-101530\nrun\tnot-a-run\nrun\t20261202-235959\n");
    assert.equal(s.dot, "/home/u/dotfiles");
    assert.deepEqual(s.runs.map(r => r.id), ["20261203-101530", "20261202-235959", "20261201-090000"]);
    assert.equal(s.runs[0].label, "03/12/2026 10:15");
    assert.deepEqual(M.parse(""), { dot: "", runs: [], real: "", pkg: "" });
});

test("maintenance: the commands run in a terminal that stays open; values are arguments, never shell text", () => {
    const u = M.updateCmd("kitty", "/home/u/dot files", "Enter");
    assert.equal(u[0], "kitty");
    assert.deepEqual(u.slice(1, 3), ["-e", "sh"]);
    assert.ok(u.includes("/home/u/dot files/install.sh"), "the path is one argument");
    assert.ok(u.includes("--update"));
    assert.doesNotMatch(u[4], /dot files/, "not inside the script text");
    const r = M.restoreCmd("kitty", "/d", "20261203-101530", true, "Enter");
    assert.deepEqual(r.slice(-4), ["/d/install.sh", "--restore", "20261203-101530", "--dry-run"]);
    assert.ok(!M.restoreCmd("kitty", "/d", "20261203-101530", false, "Enter").includes("--dry-run"));
    assert.throws(() => M.restoreCmd("kitty", "/d", "x; rm -rf ~", false, "Enter"));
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

test("terminal commands use each terminal's own form (lib/launcher.js terminalArgv)", () => {
    const N = require("../lib/nextsteps.js");
    for (const [term, head] of [["alacritty", ["alacritty", "-e", "sh"]], ["wezterm", ["wezterm", "start", "--", "sh"]],
        ["gnome-terminal", ["gnome-terminal", "--", "sh"]], ["foot", ["foot", "sh"]], ["kitty", ["kitty", "-e", "sh"]], ["", ["kitty", "-e", "sh"]]]) {
        assert.deepEqual(M.updateCmd(term, "/d", "Enter").slice(0, head.length), head, term);
        assert.deepEqual(M.restoreCmd(term, "/d", "20261203-101530", true, "Enter").slice(0, head.length), head, term);
        assert.deepEqual(M.inTerminal(term, "Enter", ["paru", "-Syu"]).slice(0, head.length), head, term);
        assert.deepEqual(N.command("quickshell-rebuild", { dot: "/d", terminal: term }).slice(0, head.length), head, term);
    }
});

test("parse + installKind: a link into /usr/share or a file owned by a package is a package install", () => {
    const Mt = require("../lib/maintenance.js");
    const m = Mt.parse("real\t/usr/share/hoangducdt-sell\npkg\thoangducdt-sell-git\n");
    assert.equal(m.real, "/usr/share/hoangducdt-sell");
    assert.equal(m.pkg, "hoangducdt-sell-git");
    assert.equal(Mt.installKind(m), "package");
    assert.equal(Mt.installKind(Mt.parse("real\t/usr/share/hoangducdt-sell\n")), "package");
    assert.equal(Mt.installKind(Mt.parse("real\t/home/u/.local/share/hoangducdt-sell\n")), "git");
    assert.equal(Mt.installKind(Mt.parse("dot\t/home/u/dotfiles\nreal\t/home/u/.local/share/hoangducdt-sell\n")), "dot");
});
