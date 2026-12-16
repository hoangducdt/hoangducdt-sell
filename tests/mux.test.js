const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const M = require("../lib/mux.js");

const text = [
    "@tmux",
    "main\t3\t1\t1700000000",
    "work stuff\t1\t0\t1700000100",
    "-evil\t1\t0\t1",
    "",
    "@zellij",
    "dev [Created 2h 3m ago] (current)",
    "old-one [Created 3days ago] (EXITED - attach to resurrect)",
    "plain",
    "No active zellij sessions found."
].join("\n");

test("parse: tmux and zellij sessions", () => {
    const s = M.parse(text);
    assert.deepEqual(s.tools, ["tmux", "zellij"]);
    assert.deepEqual(s.sessions.map(x => x.tool + ":" + x.name),
        ["tmux:main", "tmux:work stuff", "zellij:dev", "zellij:old-one", "zellij:plain"]);
    const main = s.sessions[0];
    assert.equal(main.windows, 3);
    assert.equal(main.attached, true);
    assert.equal(s.sessions[1].attached, false);
    assert.equal(s.sessions[2].attached, true);       // (current)
    assert.equal(s.sessions[2].info, "2h 3m ago");
    assert.equal(s.sessions[3].exited, true);
    assert.equal(s.sessions[2].exited, false);
});

test("parse: tools without sessions, empty / broken input", () => {
    assert.deepEqual(M.parse("@tmux\n@zellij\n"), { tools: ["tmux", "zellij"], sessions: [] });
    assert.deepEqual(M.parse(""), { tools: [], sessions: [] });
    assert.deepEqual(M.parse(null), { tools: [], sessions: [] });
    assert.deepEqual(M.parse("garbage\n@other\nx"), { tools: [], sessions: [] });
});

test("argv: attach / kill / rename / new", () => {
    const t = { tool: "tmux", name: "work stuff" }, z = { tool: "zellij", name: "dev" };
    assert.deepEqual(M.attachArgv(t), ["tmux", "attach-session", "-t", "=work stuff"]);
    assert.deepEqual(M.attachArgv(z), ["zellij", "attach", "dev"]);
    assert.deepEqual(M.killArgv(t), ["tmux", "kill-session", "-t", "=work stuff"]);
    assert.deepEqual(M.killArgv(z), ["zellij", "delete-session", "--force", "dev"]);
    assert.deepEqual(M.renameArgv(t, "new"), ["tmux", "rename-session", "-t", "=work stuff", "new"]);
    assert.deepEqual(M.renameArgv(z, "new"), ["zellij", "--session", "dev", "action", "rename-session", "new"]);
    assert.equal(M.renameArgv({ tool: "zellij", name: "old", exited: true }, "new"), null);
    assert.deepEqual(M.newArgv("tmux", "x"), ["tmux", "new-session", "-s", "x"]);
    assert.deepEqual(M.newArgv("zellij", "x"), ["zellij", "attach", "--create", "x"]);
    assert.equal(M.attachArgv({ tool: "screen", name: "a" }), null);
    assert.equal(M.attachArgv({ tool: "zellij", name: "-x" }), null);
    assert.equal(M.killArgv(null), null);
    assert.equal(M.newArgv("tmux", "a:b"), null);     // tmux turns ":" / "." into "_"
    assert.equal(M.renameArgv(t, ""), null);
    assert.equal(M.renameArgv(t, "work stuff"), null); // same name
});

test("validName", () => {
    assert.ok(M.validName("tmux", "my-session_1"));
    assert.ok(M.validName("zellij", "a.b"));
    assert.ok(!M.validName("tmux", "a.b"));
    assert.ok(!M.validName("tmux", "-x"));
    assert.ok(!M.validName("zellij", "a/b"));
    assert.ok(!M.validName("zellij", "x".repeat(65)));
    assert.ok(!M.validName("zellij", "a\nb"));
    assert.ok(!M.validName("zellij", " "));
});

test("parseTerm: search, rename", () => {
    assert.deepEqual(M.parseTerm("ma"), { query: "ma", rename: null });
    assert.deepEqual(M.parseTerm("  main > new-name "), { query: "main", rename: "new-name" });
    assert.deepEqual(M.parseTerm("main >"), { query: "main", rename: "" });
    assert.deepEqual(M.parseTerm(""), { query: "", rename: null });
    assert.equal(M.renameText({ name: "main" }), "main > ");
});

test("LIST_SH: no tmux / zellij on PATH → empty, fake tools listed", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mux-"));
    try {
        const empty = spawnSync("/bin/sh", ["-c", M.LIST_SH], { env: { PATH: dir }, encoding: "utf8" });
        assert.equal(empty.status, 0);
        assert.deepEqual(M.parse(empty.stdout), { tools: [], sessions: [] });
        fs.writeFileSync(path.join(dir, "tmux"), "#!/bin/sh\nprintf 'a\\t2\\t0\\t1\\n'\n", { mode: 0o755 });
        fs.writeFileSync(path.join(dir, "zellij"), "#!/bin/sh\necho 'No active zellij sessions found.' >&2; exit 1\n", { mode: 0o755 });
        const r = spawnSync("/bin/sh", ["-c", M.LIST_SH], { env: { PATH: dir + ":/usr/bin:/bin" }, encoding: "utf8" });
        assert.equal(r.status, 0);
        const p = M.parse(r.stdout);
        assert.deepEqual(p.tools, ["tmux", "zellij"]);
        assert.deepEqual(p.sessions.map(s => s.name), ["a"]);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
