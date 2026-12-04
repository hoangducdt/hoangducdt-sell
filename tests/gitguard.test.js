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

// audit 3 R2#3/R3#1: wrappers, subshells, other commit-making subcommands, and the repo a command
// really writes to (git -C <dir>, cd <dir> && …) — not just the hook's cwd
test("commits hidden behind wrappers / subshells / other subcommands are seen", () => {
    for (const c of ["bash -c 'git commit -m x'", 'sh -c "cd /r && git commit -m x"', "env git commit -m x",
        "(git commit -m x)", "echo $(git commit -m x)", "sudo -u me git commit -m x", "FOO=1 env -u BAR git commit",
        "timeout 30 git commit -m x", "nohup git commit -m x", "git merge --no-ff topic", "git revert HEAD",
        "git cherry-pick abc", "git am p.patch", "git pull", "git rebase main", "git tag -a v1 -m x", "git commit-tree t -m x"])
        assert.ok(G.isCommit(c), c);
    for (const c of ["git status", "git log --grep commit", "echo git commit is fine later", "git tag -l", "git diff merge"])
        assert.ok(!G.isCommit(c), c);
    assert.ok(G.isPush("bash -c 'git push origin main'"));
    assert.ok(G.isPush("env git -C ../other push"));
});

test("the target repo: git -C <dir> and cd <dir> before it, relative to cwd", () => {
    const dirs = c => G.ops(c, "/w/sell").map(o => o.kind + " " + o.dir);
    assert.deepEqual(dirs("git -C ../dot commit -m x"), ["commit /w/dot"]);
    assert.deepEqual(dirs("cd ../dot && git add -A && git commit -m x"), ["commit /w/dot"]);
    assert.deepEqual(dirs("cd /abs/r; git -C sub push"), ["push /abs/r/sub"]);
    assert.deepEqual(dirs("git commit -m x"), ["commit /w/sell"]);
    // verdict asks the identity of THAT repo
    const ids = { "/w/sell": { name: "Hoàng Đức", email: "1+hd@users.noreply.github.com" }, "/w/dot": { name: "Claude", email: "noreply@anthropic.com" } };
    const idFor = dir => ids[dir] || { name: "", email: "" };
    assert.equal(G.verdict("git commit -m x", idFor, "/w/sell"), "");
    assert.match(G.verdict("git -C ../dot commit -m x", idFor, "/w/sell"), /gh api user|get_me/);
    assert.match(G.verdict("cd ../dot && git commit -m x", idFor, "/w/sell"), /\/w\/dot/);
});

test("~ is the home folder; pull --ff-only makes no commit", () => {
    const home = process.env.HOME;
    assert.deepEqual(G.ops("git -C ~/r commit -m x", "/w").map(o => o.dir), [home + "/r"]);
    assert.deepEqual(G.ops("cd ~ && git commit", "/w").map(o => o.dir), [home]);
    assert.deepEqual(G.ops("git -C ~/r pull -q --ff-only /src main", "/w"), []);
    assert.ok(G.isCommit("git pull origin main"));
});

test("a here-document's body is data (a `cd` or `git commit` written there runs nothing)", () => {
    const c = "python3 - <<'EOF'\nprint('cd /x && git commit -m y')\nEOF\ngit -C ../dot commit -m z";
    assert.deepEqual(G.ops(c, "/w/sell").map(o => o.kind + " " + o.dir), ["commit /w/dot"]);
    assert.deepEqual(G.ops("cat <<EOF > f\ngit commit\nEOF", "/w"), []);
    assert.deepEqual(G.ops("cat <<-END | git commit -F -\n\tmsg\n\tEND", "/w").map(o => o.kind), ["commit"]);
});
