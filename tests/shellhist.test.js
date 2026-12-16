"use strict";
// Shell history search (6.126): "/hist" in the launcher lists fish / bash / zsh history, newest first,
// each command once; Enter copies it.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
const H = require("../lib/shellhist.js");

test("fish: - cmd / when, its \\n and \\\\ escapes", () => {
    const t = "- cmd: ls -la\n  when: 100\n- cmd: echo a\\nb \\\\x\n  when: 200\n  paths:\n    - foo\n- cmd: git status\n  when: 150\n";
    assert.deepEqual(H.parseFish(t), [{ cmd: "ls -la", when: 100 }, { cmd: "echo a\nb \\x", when: 200 }, { cmd: "git status", when: 150 }]);
    assert.deepEqual(H.parseFish(""), []);
});

test("bash: plain lines, and #<time> lines before a command (HISTTIMEFORMAT)", () => {
    assert.deepEqual(H.parseBash("ls\ncd /tmp\n\n"), [{ cmd: "ls", when: 0 }, { cmd: "cd /tmp", when: 0 }]);
    assert.deepEqual(H.parseBash("#1700000000\nmake\n#1700000100\nmake test\n"), [{ cmd: "make", when: 1700000000 }, { cmd: "make test", when: 1700000100 }]);
    assert.deepEqual(H.parseBash("#not a time\n"), [{ cmd: "#not a time", when: 0 }]);
});

test("zsh: extended (: time:dur;cmd), a command over lines (trailing \\), plain lines", () => {
    const t = ": 1700000000:0;ls\n: 1700000050:3;for i in 1 2\\\ndo echo $i\\\ndone\nplain cmd\n";
    assert.deepEqual(H.parseZsh(t), [{ cmd: "ls", when: 1700000000 }, { cmd: "for i in 1 2\ndo echo $i\ndone", when: 1700000050 }, { cmd: "plain cmd", when: 0 }]);
});

test("parse: the sections LIST_SH prints, newest first, each command once (its newest), bounded", () => {
    const text = "@@fish\n- cmd: ls\n  when: 300\n- cmd: vim a\n  when: 100\n" +
        "@@bash\nls\nmake\n" +
        "@@zsh\n: 200:0;git log\n: 50:0;vim a\n";
    const r = H.parse(text);
    assert.deepEqual(r.map(x => x.cmd), ["ls", "git log", "vim a", "make"]);
    assert.deepEqual(r[0], { cmd: "ls", when: 300, shell: "fish" });
    assert.equal(r.find(x => x.cmd === "vim a").shell, "fish");
    assert.equal(r.find(x => x.cmd === "make").shell, "bash", "an untimed line after the timed ones");
    const many = "@@bash\n" + Array.from({ length: 3000 }, (_, i) => "c" + i).join("\n");
    assert.equal(H.parse(many).length, H.MAX);
    assert.equal(H.parse(many)[0].cmd, "c2999", "later lines of an untimed file are newer");
    assert.deepEqual(H.parse("@@fish\n- cmd:   \n  when: 1\n"), [], "empty commands dropped");
});

test("LIST_SH reads each history file that exists, its last lines, in a marked section", () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "hist-"));
    try {
        fs.mkdirSync(path.join(home, ".local/share/fish"), { recursive: true });
        fs.writeFileSync(path.join(home, ".local/share/fish/fish_history"), "- cmd: ls\n  when: 1\n");
        fs.writeFileSync(path.join(home, ".zsh_history"), ": 2:0;pwd\n");
        const env = { PATH: process.env.PATH, HOME: home };
        const r = spawnSync("sh", ["-c", H.LIST_SH], { env, encoding: "utf8" });
        assert.equal(r.stdout, "@@fish\n- cmd: ls\n  when: 1\n@@zsh\n: 2:0;pwd\n");
    } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test("parse: a command named like an Object property is kept", () => {
    assert.deepEqual(H.parse("@@bash\nconstructor\ntoString\n__proto__\n").map(x => x.cmd), ["__proto__", "toString", "constructor"]);
});
