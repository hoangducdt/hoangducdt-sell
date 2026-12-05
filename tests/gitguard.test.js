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

// ── audit 4 R2#2: git's own hooks (.githooks) judge every commit, whatever the command looked like ──
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
const ROOT = path.join(__dirname, "..");
const CLAUDE = ["Claude", "noreply" + "@anthropic.com"];
// a scratch repo with this repo's hooks and git-guard.js, identity "Real", hooksPath set as SessionStart does
function scratch() {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "gg-"));
    const g = (...a) => spawnSync("git", ["-C", d, ...a], { encoding: "utf8", env: cleanEnv() });
    g("init", "-q"); g("config", "user.name", "Real"); g("config", "user.email", "1+real@users.noreply.github.com");
    fs.mkdirSync(path.join(d, "scripts"));
    fs.copyFileSync(path.join(ROOT, "scripts/git-guard.js"), path.join(d, "scripts/git-guard.js"));
    fs.cpSync(path.join(ROOT, ".githooks"), path.join(d, ".githooks"), { recursive: true });
    assert.equal(G.ensureHooks(d), "");
    assert.equal(g("config", "core.hooksPath").stdout.trim(), ".githooks");
    return d;
}
function cleanEnv(extra) {
    const e = { ...process.env, ...(extra || {}) };
    for (const k of Object.keys(e)) if (/^GIT_(AUTHOR|COMMITTER)_|^GIT_CONFIG_/.test(k) && !(extra && k in extra)) delete e[k];
    return e;
}
const sh = (d, script, env) => spawnSync("bash", ["-c", script], { cwd: d, encoding: "utf8", env: cleanEnv(env) });
const commits = d => Number(spawnSync("git", ["-C", d, "rev-list", "--all", "--count"], { encoding: "utf8" }).stdout.trim() || 0);

test("git hooks: a commit under Claude's identity is refused however it was set (env, -c, --author, alias, eval, a script, --config-env, GIT_CONFIG_*)", () => {
    const d = scratch();
    try {
        const ways = [
            [`git commit -q --allow-empty -m x`, { GIT_AUTHOR_NAME: CLAUDE[0], GIT_AUTHOR_EMAIL: CLAUDE[1] }],
            [`git -c user.name=${CLAUDE[0]} -c 'user.email=${CLAUDE[1]}' commit -q --allow-empty -m x`],
            [`git commit -q --allow-empty "--author=${CLAUDE[0]} <${CLAUDE[1]}>" -m x`],
            [`git -c alias.k=commit -c user.email=${CLAUDE[1]} k -q --allow-empty -m x`],
            [`g=git; eval "$g -c user.email=${CLAUDE[1]} commit -q --allow-empty -m x"`],
            [`printf 'git -c user.email=${CLAUDE[1]} commit -q --allow-empty -m x' > c.sh; bash ./c.sh`],
            [`E=${CLAUDE[1]} git --config-env=user.email=E commit -q --allow-empty -m x`],
            [`git commit -q --allow-empty -m x`, { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "user.email", GIT_CONFIG_VALUE_0: CLAUDE[1] }],
            [`git merge -q --no-ff --allow-unrelated-histories -m m side`, { GIT_COMMITTER_EMAIL: CLAUDE[1] }],
        ];
        sh(d, "git commit -q --allow-empty -m base && git branch side && git checkout -q side && git commit -q --allow-empty -m s && git checkout -q -");
        const base = commits(d);
        for (const [cmd, env] of ways) {
            const r = sh(d, cmd, env);
            assert.notEqual(r.status, 0, cmd);
            assert.match(r.stderr, /git-guard/, cmd + "\n" + r.stderr);
            assert.equal(commits(d), base, "no commit made: " + cmd);
        }
        assert.equal(sh(d, "git commit -q --allow-empty -m ok").status, 0, "the person's own identity commits");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("git hooks: Claude trailers in the message are refused; pre-push refuses a Claude commit or trailer to be sent", () => {
    const d = scratch();
    try {
        const tr = "Co-Authored-By: " + CLAUDE[0] + " <" + CLAUDE[1] + ">";
        let r = sh(d, `git commit -q --allow-empty -m "x" -m "${tr}"`);
        assert.notEqual(r.status, 0); assert.match(r.stderr, /Co-Authored-By/);
        assert.equal(sh(d, "git commit -q --allow-empty -m ok").status, 0);
        const head = sh(d, "git rev-parse HEAD").stdout.trim(), zero = "0".repeat(40);
        const push = stdin => spawnSync("node", [path.join(d, "scripts/git-guard.js"), "githook", "pre-push", "origin", "url"], { cwd: d, input: stdin, encoding: "utf8", env: cleanEnv() });
        assert.equal(push(`refs/heads/main ${head} refs/heads/main ${zero}\n`).status, 0, "own commits go");
        // a commit made under Claude's identity without the hooks (plumbing): stopped at push
        const tree = sh(d, "git write-tree").stdout.trim();
        const bad = spawnSync("git", ["-C", d, "commit-tree", tree, "-p", head, "-m", "y"], { encoding: "utf8", env: cleanEnv({ GIT_AUTHOR_NAME: CLAUDE[0], GIT_AUTHOR_EMAIL: CLAUDE[1] }) }).stdout.trim();
        r = push(`refs/heads/main ${bad} refs/heads/main ${zero}\n`);
        assert.equal(r.status, 1); assert.match(r.stderr, /đứng tên "Claude/);
        const trl = spawnSync("git", ["-C", d, "commit-tree", tree, "-p", head, "-m", "z\n\n" + tr], { encoding: "utf8", env: cleanEnv() }).stdout.trim();
        r = push(`refs/heads/main ${trl} refs/heads/main ${head}\n`);
        assert.equal(r.status, 1); assert.match(r.stderr, /Co-Authored-By/);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("PreToolUse: switching the hooks off is refused; reading trailers or a repo it can't resolve is not", () => {
    for (const c of ["git commit --no-verify -m x", "git push --no-verify", "git commit -n -m x", "git -c core.hooksPath=/dev/null commit -m x",
        "git config core.hooksPath /tmp/h", "git config --unset core.hooksPath", "GIT_CONFIG_COUNT=1 git commit -m x", "git --config-env=user.email=E commit"])
        assert.notEqual(G.forbidden(c), "", c);
    for (const c of ["git log --format=%B | grep -i 'Co-Authored-By: Claude'", "git config --get core.hooksPath",
        "echo 'the SessionStart hook sets core.hooksPath = .githooks'", "git commit -m 'fix -n flag parsing' -q", "git commit -nothing",
        'git commit -m "refuse --no-verify"', "git commit -q -F - <<EOF\nrefuse --no-verify and core.hooksPath changes\nEOF"])
        assert.equal(G.forbidden(c), c === "git commit -nothing" ? G.forbidden(c) : "", c);
    // `cd $r` (a variable the hook can't resolve): left to git's own hooks, not a placeholder identity
    const idFor = dir => (dir.includes("$") ? { name: "", email: "", unknown: true } : { name: "Real", email: "1+r@users.noreply.github.com" });
    assert.equal(G.verdict('for r in a b; do (cd $r && git commit -m x); done', idFor, "/w"), "");
    assert.deepEqual(G.ops("eval git commit -m x", "/w").map(o => o.kind), ["commit"]);
    assert.deepEqual(G.ops("pushd /w/dot && git commit -m x", "/w").map(o => o.dir), ["/w/dot"]);
});
