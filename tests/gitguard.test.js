// scripts/git-guard.js: commits carry the person's own git identity, never Claude's unless allowed
const test = require("node:test");
const assert = require("node:assert");
const G = require("../scripts/git-guard.js");

test("placeholder identity: Claude, an anthropic.com address or nothing", () => {
    assert.ok(G.isPlaceholder("Claude", "noreply@anthropic.com"));
    assert.ok(G.isPlaceholder("Someone", "noreply@anthropic.com"));
    assert.ok(G.isPlaceholder("claude", "x@example.org"));
    assert.ok(G.isPlaceholder("", ""));
    assert.ok(G.isPlaceholder("Hoàng", ""));
    assert.ok(!G.isPlaceholder("Hoàng Đức", "123+hd@users.noreply.github.com"));
    assert.ok(!G.isPlaceholder("Claudette", "c@example.org"));
});

test("which commands make a commit", () => {
    assert.ok(G.isCommit('git commit -m "x"'));
    assert.ok(G.isCommit("git -C /repo commit --amend --no-edit"));
    assert.ok(G.isCommit("git add -A && git commit -F msg.txt"));
    assert.ok(G.isCommit("cd x; git commit"));
    assert.ok(!G.isCommit("git status"));
    assert.ok(!G.isCommit("git log --grep commit"));
    assert.ok(!G.isCommit("echo git commit is fine later"));
});

test("forbidden authorship in a command", () => {
    assert.match(G.forbidden('git commit --author="Claude <noreply@anthropic.com>" -m x'), /--author/);
    assert.match(G.forbidden("git -c user.name=X -c user.email=y commit -m x"), /-c user/);
    assert.match(G.forbidden("GIT_AUTHOR_NAME=X git commit -m x"), /GIT_AUTHOR/);
    assert.match(G.forbidden('git commit -m "x\n\nCo-Authored-By: Claude <noreply@anthropic.com>"'), /Co-Authored-By/);
    assert.match(G.forbidden('git commit -m "x\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)"'), /Generated with/);
    assert.match(G.forbidden('git commit -m "x https://claude.ai/code/session_abc"'), /link phiên/);
    assert.equal(G.forbidden('git commit -m "Sửa GPU: bớt vẽ lại"'), "");
    assert.equal(G.forbidden("git status"), "");
});

test("pretool verdict: blocks a commit under the placeholder unless allowed", () => {
    const claude = { name: "Claude", email: "noreply@anthropic.com", allow: false };
    const me = { name: "Hoàng Đức", email: "1+hd@users.noreply.github.com", allow: false };
    assert.match(G.verdict('git commit -m "x"', claude), /get_me|gh api user/);
    assert.equal(G.verdict('git commit -m "x"', me), "");
    assert.equal(G.verdict('git commit -m "x"', { ...claude, allow: true }), "");
    assert.equal(G.verdict("git status", claude), "");
    // a push that would send commits already made under the placeholder (the cloud case)
    const pushing = { ...me, authors: [{ name: "Claude", email: "noreply@anthropic.com" }] };
    assert.match(G.verdict("git push -u origin work", pushing), /reset-author/);
    assert.equal(G.verdict("git push", { ...me, authors: [{ name: me.name, email: me.email }] }), "");
    assert.equal(G.verdict("git push", { ...pushing, allow: true }), "");
    // forbidden authorship is refused whoever is configured
    assert.match(G.verdict("git commit --author=X -m x", me), /--author/);
});

test("identity from a GitHub user: noreply address keeps the person's email private", () => {
    assert.deepStrictEqual(G.fromGithub({ login: "hd", id: 42, name: "Hoàng Đức" }),
        { name: "Hoàng Đức", email: "42+hd@users.noreply.github.com" });
    assert.deepStrictEqual(G.fromGithub({ login: "hd", id: 42, name: null }),
        { name: "hd", email: "42+hd@users.noreply.github.com" });
    assert.equal(G.fromGithub({ login: "", id: 1 }), null);
    assert.equal(G.fromGithub(null), null);
});

test("both repos carry the same guard and hook settings", () => {
    const fs = require("node:fs"), path = require("node:path");
    const root = path.join(__dirname, "..");
    const s = JSON.parse(fs.readFileSync(path.join(root, ".claude/settings.json"), "utf8"));
    const cmds = JSON.stringify(s.hooks);
    assert.match(cmds, /git-guard\.js\W+session/);
    assert.match(cmds, /git-guard\.js\W+pretool/);
    assert.equal(s.hooks.PreToolUse[0].matcher, "Bash");
});
