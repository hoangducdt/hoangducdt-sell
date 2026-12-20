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
    // (the machine's own git config stays out: a cloud machine signs every commit with Claude's key)
    if (!(extra && "GIT_CONFIG_GLOBAL" in extra)) e.GIT_CONFIG_GLOBAL = "/dev/null";
    if (!(extra && "GIT_CONFIG_SYSTEM" in extra)) e.GIT_CONFIG_SYSTEM = "/dev/null";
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

// audit 6 R2#L3: an annotated tag carries its own tagger + message — pre-push only read commits, so a
// tag made under Claude's identity (or with a Claude trailer) went out.
test("pre-push: an annotated tag's tagger and message are checked like a commit's (audit 6 R2#L3)", () => {
    const d = scratch();
    try {
        assert.equal(sh(d, "git commit -q --allow-empty -m ok").status, 0);
        const zero = "0".repeat(40);
        const push = (ref, sha) => spawnSync("node", [path.join(d, "scripts/git-guard.js"), "githook", "pre-push", "origin", "url"], { cwd: d, input: `${ref} ${sha} ${ref} ${zero}\n`, encoding: "utf8", env: cleanEnv() });
        const tag = (name, env, msg) => {
            const r = spawnSync("git", ["-C", d, "tag", "-a", name, "-m", msg], { encoding: "utf8", env: cleanEnv(env) });
            assert.equal(r.status, 0, r.stderr);
            return sh(d, "git rev-parse refs/tags/" + name).stdout.trim();
        };
        assert.equal(push("refs/tags/v1", tag("v1", {}, "v1")).status, 0, "own tag goes");
        let r = push("refs/tags/v2", tag("v2", { GIT_COMMITTER_NAME: CLAUDE[0], GIT_COMMITTER_EMAIL: CLAUDE[1] }, "v2"));
        assert.equal(r.status, 1); assert.match(r.stderr, /Tag .*đứng tên "Claude/);
        r = push("refs/tags/v3", tag("v3", {}, "v3\n\nCo-Authored-By: " + CLAUDE[0] + " <" + CLAUDE[1] + ">"));
        assert.equal(r.status, 1); assert.match(r.stderr, /Co-Authored-By/);
        r = push("refs/tags/v4", tag("v4", { GIT_COMMITTER_EMAIL: "real.person@example.org" }, "v4"));
        assert.equal(r.status, 1); assert.match(r.stderr, /noreply/);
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

// audit 5 R2#4: PR bodies opened from a cloud project carried "Generated by Claude Code", a project
// thread link and "Requested by **<real name>**" — the filter knew only "Generated with" and /session.
const GEN = "Generated " + "by [Claude Code](https://claude.ai/code)";
const THREAD = "[project thread](https://claude.ai/code/" + "project/chan_x?thread=cmsg_y)";
const REQ = "_Requested " + "by **Some Person**";
test("Claude attribution in a message: every form seen on GitHub is refused (audit 5 R2#4)", () => {
    for (const t of [GEN, THREAD, REQ, "Generated with Claude Code"]) assert.notEqual(G.badMessage("fix\n\n" + t), "", t);
    assert.equal(G.badMessage("fix the thread list\n\nrequested in the issue"), "");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "gg-body-")), f = path.join(d, "body.md");
    try {
        fs.writeFileSync(f, "Summary\n\n" + GEN + "\n");
        for (const c of [`gh pr create --title t --body-file ${f}`, `gh pr edit 2 -F ${f}`, `git commit -q -F ${f}`, `gh issue create --body-file=${f}`])
            assert.notEqual(G.forbidden(c), "", c);
        fs.writeFileSync(f, "Summary\n");
        assert.equal(G.forbidden(`gh pr create --title t --body-file ${f}`), "");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
    // the GitHub MCP tools write PR / issue text too (the hook matcher covers them)
    const mcp = input => spawnSync("node", [path.join(ROOT, "scripts/git-guard.js"), "pretool"], { input: JSON.stringify(input), encoding: "utf8", env: cleanEnv() });
    assert.equal(mcp({ tool_name: "mcp__github__create_pull_request", tool_input: { title: "t", body: "x\n\n" + GEN } }).status, 2);
    assert.equal(mcp({ tool_name: "mcp__github__create_pull_request", tool_input: { title: "t", body: "x" } }).status, 0);
    const s = JSON.parse(fs.readFileSync(path.join(ROOT, ".claude/settings.json"), "utf8"));
    assert.ok(s.hooks.PreToolUse.some(h => new RegExp(h.matcher).test("mcp__claude_ai_github__update_pull_request")), "MCP GitHub tools matched");
});

// audit 5 R2#3: commits from cloud sessions / web merges brought the person's real email back into the
// public history — the guard refused only Claude's placeholder. Now an address other than GitHub's
// noreply one is refused too, unless the person allows it (git config gitguard.allowEmail true).
test("a personal email is refused at commit and push unless allowed (audit 5 R2#3)", () => {
    const real = { name: "Real", email: "real.person@example.org", allow: false };
    assert.match(G.verdict('git commit -m "x"', real), /noreply/);
    assert.equal(G.verdict('git commit -m "x"', { ...real, allowEmail: true }), "");
    assert.equal(G.verdict('git commit -m "x"', { ...real, email: "1+real@users.noreply.github.com" }), "");
    assert.match(G.verdict("git push", { name: "Real", email: "1+real@users.noreply.github.com", authors: [{ name: "Real", email: real.email }] }), /noreply/);
    const d = scratch();
    try {
        let r = sh(d, "git commit -q --allow-empty -m x", { GIT_AUTHOR_EMAIL: real.email });
        assert.notEqual(r.status, 0); assert.match(r.stderr, /noreply/);
        sh(d, "git config gitguard.allowEmail true");
        assert.equal(sh(d, "git commit -q --allow-empty -m x", { GIT_AUTHOR_EMAIL: real.email }).status, 0);
        sh(d, "git config --unset gitguard.allowEmail");
        const head = sh(d, "git rev-parse HEAD").stdout.trim(), zero = "0".repeat(40);
        r = spawnSync("node", [path.join(d, "scripts/git-guard.js"), "githook", "pre-push", "origin", "url"], { cwd: d, input: `refs/heads/main ${head} refs/heads/main ${zero}\n`, encoding: "utf8", env: cleanEnv() });
        assert.equal(r.status, 1); assert.match(r.stderr, /noreply/);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

// audit 5 R3#9: without node every Bash command was refused (exit 2), `ls` included — only commands
// that may touch git are refused now (git's own hooks still need node and fail closed at commit).
test("no node on the machine: only git / gh commands are refused by the hook (audit 5 R3#9)", () => {
    const s = JSON.parse(fs.readFileSync(path.join(ROOT, ".claude/settings.json"), "utf8"));
    const cmd = s.hooks.PreToolUse.find(h => h.matcher === "Bash").hooks[0].command;
    const bin = fs.mkdtempSync(path.join(os.tmpdir(), "gg-nonode-"));
    try {
        for (const t of ["sh", "grep", "printf"]) { const w = spawnSync("sh", ["-c", "command -v " + t], { encoding: "utf8" }).stdout.trim(); fs.symlinkSync(w, path.join(bin, t)); }
        const run = c => spawnSync("/bin/sh", ["-c", cmd], { input: JSON.stringify({ tool_input: { command: c } }), encoding: "utf8", env: { PATH: bin, CLAUDE_PROJECT_DIR: ROOT } }).status;
        assert.equal(run("ls -la"), 0);
        assert.equal(run("git commit -m x"), 2);
        assert.equal(run("cd /x && gh pr list"), 2);
    } finally { fs.rmSync(bin, { recursive: true, force: true }); }
});

// audit 5 R2#7: revert / cherry-pick / am / rebase / commit-tree + update-ref run none of the four
// hooks — a commit under Claude's identity landed on a branch. reference-transaction sees every ref
// update; PreToolUse also refuses self-allowing and taking the hooks away, and follows GIT_DIR= /
// env -C / a variable set earlier in the line to the repo a command writes to.
test("git hooks: every way of putting a Claude commit on a branch is refused (reference-transaction, audit 5 R2#7)", () => {
    const d = scratch();
    try {
        const g = s => sh(d, s);
        g("echo b > b.txt && git add b.txt && git commit -q -m base && echo r > r.txt && git add r.txt && git commit -q -m real && git format-patch -q -1 -o p && git branch side && git reset -q --hard HEAD~1");
        const base = g("git rev-parse HEAD").stdout.trim(), side = g("git rev-parse side").stdout.trim();
        const main = g("git branch --show-current").stdout.trim();
        g(`git config user.name ${CLAUDE[0]} && git config user.email ${CLAUDE[1]}`);
        for (const cmd of [`git cherry-pick ${side}`, "git revert --no-edit HEAD", "git am -q p/*.patch",
            `git checkout -q side && git rebase -q --force-rebase ${base}`,
            `c=$(git commit-tree -m ct "HEAD^{tree}" -p HEAD) && git update-ref refs/heads/${main} "$c"`]) {
            const r = g(cmd);
            g(`git am --abort; git rebase --abort; git cherry-pick --abort; git checkout -q -f ${main}`);
            assert.match(r.stderr, /git-guard/, cmd + "\n" + r.stderr);
            assert.equal(g("git rev-parse HEAD").stdout.trim(), base, "HEAD unchanged: " + cmd);
            assert.equal(g("git rev-parse side").stdout.trim(), side, "side unchanged: " + cmd);
        }
        // a commit made elsewhere under Claude's identity, put on a branch here by update-ref
        g("git config user.name Real && git config user.email 1+real@users.noreply.github.com");
        const c = spawnSync("git", ["-C", d, "commit-tree", "-m", "ct", base + "^{tree}", "-p", base], { encoding: "utf8", env: cleanEnv({ GIT_AUTHOR_NAME: CLAUDE[0], GIT_AUTHOR_EMAIL: CLAUDE[1], GIT_COMMITTER_NAME: CLAUDE[0], GIT_COMMITTER_EMAIL: CLAUDE[1] }) }).stdout.trim();
        assert.notEqual(g(`git update-ref refs/heads/x ${c}`).status, 0, "update-ref to a Claude commit");
        // the person's own identity: all of these go through
        for (const cmd of [`git cherry-pick ${side}`, "git revert --no-edit HEAD", `git checkout -q side && git rebase -q --force-rebase ${base} && git checkout -q ${main}`])
            assert.equal(g(cmd).status, 0, cmd);
        // commits of other people fetched from elsewhere (their own address) are not "made here"
        const o = fs.mkdtempSync(path.join(os.tmpdir(), "gg-other-"));
        try {
            spawnSync("git", ["clone", "-q", d, o], { env: cleanEnv() });
            spawnSync("git", ["-C", o, "commit", "-q", "--allow-empty", "-m", "theirs"], { env: cleanEnv({ GIT_AUTHOR_NAME: "Other", GIT_AUTHOR_EMAIL: "other@example.org", GIT_COMMITTER_NAME: "Other", GIT_COMMITTER_EMAIL: "other@example.org" }) });
            assert.equal(g(`git pull -q --ff-only ${o} ${main}`).status, 0, "pull of another person's commit");
        } finally { fs.rmSync(o, { recursive: true, force: true }); }
        // allowed by the person: a Claude commit goes
        g(`git config gitguard.allowClaudeAuthor true && git config user.name ${CLAUDE[0]} && git config user.email ${CLAUDE[1]}`);
        assert.equal(g("git commit -q --allow-empty -m allowed && git update-ref refs/heads/y HEAD").status, 0, "allowed");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("PreToolUse: allowing Claude / a personal email and taking the hooks away are refused (audit 5 R2#7)", () => {
    for (const c of ["git config gitguard.allowClaudeAuthor true", "git config --local gitguard.allowEmail true",
        "git -C ../dot config gitguard.allowclaudeauthor yes", "git config --remove-section core", "git config --rename-section core x",
        "rm -rf .githooks", "rm .githooks/pre-commit", "chmod -x .githooks/pre-commit", "mv scripts/git-guard.js /tmp/x",
        "echo exit 0 > .githooks/pre-push", "sed -i 1d .githooks/pre-commit", "truncate -s0 scripts/git-guard.js", "unlink .githooks/commit-msg",
        "cd .githooks && rm pre-commit", "printf x >> ../dot/.githooks/reference-transaction", "rm -f .git/config",
        "bash -c 'rm -rf .githooks'", "git rm -r -q .githooks", "git -C ../dot mv scripts/git-guard.js x.js", "git checkout HEAD~3 -- .githooks/pre-push", "sh -c 'git config gitguard.allowEmail true'"])
        assert.notEqual(G.forbidden(c), "", c);
    for (const c of ["git config --get gitguard.allowClaudeAuthor", "git config --unset gitguard.allowEmail", "cat .githooks/pre-commit",
        "ls -la .githooks", "cp .githooks/pre-push ../dot/.githooks/", "node scripts/git-guard.js pretool", "grep -n x scripts/git-guard.js",
        "git diff -- .githooks", "git add .githooks/reference-transaction", "git checkout main", "echo 'rm -rf .githooks is refused'",
        "git commit -q -m 'x' -m 'người dùng tự chạy `git config gitguard.allowClaudeAuthor true`'", "diff .githooks/pre-push ../dot/.githooks/pre-push"])
        assert.equal(G.forbidden(c), "", c);
});

test("the target repo: GIT_DIR=, env -C, a variable set earlier in the line, $HOME (audit 5 R2#7)", () => {
    const dirs = c => G.ops(c, "/w/sell").map(o => o.kind + " " + o.dir);
    assert.deepEqual(dirs("GIT_DIR=/b/.git git commit -m x"), ["commit /b/.git"]);
    assert.deepEqual(dirs("git --work-tree=/b --git-dir=/b/.git commit -m x"), ["commit /b/.git"]);
    assert.deepEqual(dirs("env -C /b git commit -m x"), ["commit /b"]);
    assert.deepEqual(dirs("env --chdir=/b git commit -m x"), ["commit /b"]);
    assert.deepEqual(dirs("D=/b; cd $D && git commit -m x"), ["commit /b"]);
    assert.deepEqual(dirs('D=/b; git -C "${D}/r" commit -m x'), ["commit /b/r"]);
    assert.deepEqual(dirs("cd $HOME/r && git commit -m x"), ["commit " + path.join(process.env.HOME, "r")]);
    assert.deepEqual(dirs("cd $NOPE_UNSET_X && git commit -m x").map(s => s.includes("$")), [true]);
});

// A cloud session's machine signs every commit with Claude's own SSH key (commit.gpgsign true,
// user.signingkey under /home/claude/, gpg.ssh.program /tmp/code-sign): a commit carrying that
// signature is Claude's, whoever it is "by". SessionStart turns signing off in the repo; the
// git hooks refuse a commit signed that way; Claude does not change signing settings (2026-12-09).
test("Claude's signing key: recognised by its path / program, not a person's own key", () => {
    assert.equal(G.isCloudSigning({ key: "/home/claude/.ssh/commit_signing_key.pub", program: "/tmp/code-sign" }), true);
    assert.equal(G.isCloudSigning({ key: "/x/home/claude/.ssh/id.pub", program: "" }), true);
    assert.equal(G.isCloudSigning({ key: "", program: "/tmp/code-sign" }), true);
    assert.equal(G.isCloudSigning({ key: "~/.ssh/id_ed25519.pub", program: "" }), false);
    assert.equal(G.isCloudSigning({ key: "ABCDEF0123456789", program: "/usr/bin/gpg" }), false);
    assert.equal(G.isCloudSigning({}), false);
});

test("PreToolUse: Claude does not change commit signing (gpgsign, signing key, program)", () => {
    for (const c of ["git config commit.gpgsign true", "git config --global commit.gpgsign true", "git config user.signingkey /k.pub",
        "git config gpg.ssh.program /tmp/code-sign", "git config gpg.format ssh", "git -c commit.gpgsign=true commit -m x", "git config tag.gpgsign true"])
        assert.match(G.forbidden(c), /ký|sign/i, c);
    for (const c of ["git config --get commit.gpgsign", "git config --show-origin --get-regexp gpg", "git log --show-signature"])
        assert.equal(G.forbidden(c), "", c);
});

function cloudSigner(d) {
    const home = path.join(d, ".fake", "home", "claude", ".ssh");
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(path.join(home, "commit_signing_key.pub"), "");
    const prog = path.join(d, ".fake", "code-sign");
    fs.writeFileSync(prog, '#!/bin/sh\nfor a; do f=$a; done\nprintf -- "-----BEGIN SSH SIGNATURE-----\\nU1NIU0lH\\n-----END SSH SIGNATURE-----\\n" > "$f.sig"\n', { mode: 0o755 });
    return { key: path.join(home, "commit_signing_key.pub"), prog };
}

test("git hooks: a commit signed with Claude's key is refused; SessionStart turns that signing off", () => {
    const d = scratch();
    const saved = [process.env.GIT_CONFIG_GLOBAL, process.env.GIT_CONFIG_SYSTEM];
    process.env.GIT_CONFIG_GLOBAL = process.env.GIT_CONFIG_SYSTEM = "/dev/null";   // (G.* in-process: not the machine's config)
    try {
        const g = s => sh(d, s);
        fs.writeFileSync(path.join(d, ".git", "info", "exclude"), ".fake/\n");
        const s = cloudSigner(d);
        g(`git config gpg.format ssh && git config gpg.ssh.program ${s.prog} && git config user.signingkey ${s.key} && git config commit.gpgsign true`);
        const r = g("git commit -q --allow-empty -m signed");
        assert.notEqual(r.status, 0, "signed by Claude's key: " + r.stderr);
        assert.match(r.stderr, /git-guard/);
        assert.equal(commits(d), 0);
        // explicit -S with signing off in config: still refused
        g("git config commit.gpgsign false");
        assert.notEqual(g("git commit -q -S --allow-empty -m s2").status, 0, "-S");
        assert.equal(g("git commit -q --allow-empty -m plain").status, 0, "unsigned goes");
        // SessionStart: signing on again → turned off in the repo (the machine's global config untouched)
        g("git config commit.gpgsign true && git config tag.gpgsign true");
        assert.equal(G.ensureNoCloudSign(d) !== "", true);
        assert.equal(g("git config --local --type=bool commit.gpgsign").stdout.trim(), "false");
        assert.equal(g("git config --local --type=bool tag.gpgsign").stdout.trim(), "false");
        assert.equal(g("git commit -q --allow-empty -m after").status, 0, "after SessionStart");
        assert.equal(G.ensureNoCloudSign(d), "", "second run: nothing to do");
        // a person's own key: left alone
        g("git config --unset gpg.ssh.program && git config user.signingkey ~/.ssh/id_ed25519.pub && git config commit.gpgsign true");
        assert.equal(G.ensureNoCloudSign(d), "");
        assert.equal(g("git config --local --type=bool commit.gpgsign").stdout.trim(), "true");
    } finally {
        for (const [k, v] of [["GIT_CONFIG_GLOBAL", saved[0]], ["GIT_CONFIG_SYSTEM", saved[1]]]) if (v === undefined) delete process.env[k]; else process.env[k] = v;
        fs.rmSync(d, { recursive: true, force: true });
    }
});

// audit 6 R2#M3: the second layer (.githooks, core.hooksPath) switched off by commands layer 1 let through
test("forbidden / hooksTouched: cp / install / rsync onto a hook, an interpreter writing one, include.path, config unset", () => {
    for (const cmd of ["cp /dev/null .githooks/pre-commit", "install -m 755 x .githooks/pre-push", "rsync -a x/ .githooks/",
                       "cp x .git/config", `python3 -c "open('.githooks/pre-commit','w').write('')"`, "node -e \"require('fs').writeFileSync('.git/config','')\""])
        assert.notEqual(G.hooksTouched(cmd), "", cmd);
    assert.equal(G.hooksTouched("cp .githooks/pre-commit /tmp/x"), "", "copying one out is fine");
    for (const cmd of ["git config include.path /tmp/x", "git config --add include.path ../x", "git config includeIf.gitdir:~/.path /tmp/x",
                       "git config unset core.hooksPath", "git config --local unset core.hooksPath"])
        assert.notEqual(G.forbidden(cmd), "", cmd);
    assert.equal(G.forbidden("git config --get include.path"), "");
});
test("pretool: core.hooksPath set elsewhere (e.g. the machine's /etc/gitconfig) → a git command is refused, not only warned", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "gg-hp-"));
    try {
        spawnSync("git", ["init", "-q", d]); fs.mkdirSync(path.join(d, ".githooks"));
        spawnSync("git", ["-C", d, "config", "core.hooksPath", "/dev/null"]);
        const r = spawnSync("node", [path.join(__dirname, "../scripts/git-guard.js"), "pretool"], { encoding: "utf8",
            input: JSON.stringify({ tool_name: "Bash", tool_input: { command: "git commit --allow-empty -m x" }, cwd: d }) });
        assert.equal(r.status, 2, r.stderr);
        assert.match(r.stderr, /core\.hooksPath/);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

// audit 6 R2#M4: a PR / release / comment body from a file or stdin other than --body-file got past
test("forbidden: a Claude signature in a body handed over by @file, --input, --notes-file, $var or stdin", () => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "gg-body-")), f = path.join(d, "body.md");
    // (the signature built in pieces: written whole here, this file itself would be refused by the hook)
    fs.writeFileSync(f, "Fix\n\n🤖 " + "Generated" + " with [Claude Code](https://claude.com/claude-code)\n");
    try {
        for (const cmd of [`gh api repos/o/r/issues/1/comments -F body=@${f}`, `gh api repos/o/r/issues/1/comments --field body=@${f}`,
                           `gh api repos/o/r/pulls --input ${f}`, `gh release create v1 --notes-file ${f}`, `gh release create v1 --notes-file=${f}`,
                           `F=${f}; gh pr create --body-file "$F"`, `cat ${f} | gh pr create -F -`, `gh pr create --body-file - < ${f}`])
            assert.notEqual(G.forbidden(cmd), "", cmd);
        assert.equal(G.forbidden(`gh api repos/o/r/issues -F title=x -F body=@/nonexistent`), "");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

// audit 7 R2#M1 / R2#H4: ways around the first layer that it did not see
test("PreToolUse: --no-verify cut short, -n in a cluster, a $var git, include.path by -c, worktree config, find -delete, send-pack, gh api author (audit 7)", () => {
    for (const c of ["git commit --no-verif -m x", "git commit --no-veri -m x", "git push --no-ver", "git commit -nm x", "git commit -an -m x",
        "git commit -nothing", "g=git; $g commit --no-verify -m x", "g=git; ${g} commit -n -m x", "git -c include.path=/tmp/x commit -m x",
        "git -c includeIf.gitdir:/w/.path=/tmp/x commit -m x", "git config extensions.worktreeConfig true",
        "printf '[core]\\n\\thooksPath=/dev/null\\n' >> .git/config.worktree", "find .githooks -delete", "find .githooks/ -type f -exec rm {} +",
        "git send-pack ../r.git HEAD:refs/heads/x", "git http-push https://h/r.git main",
        "gh api repos/o/r/contents/f -X PUT -f message=x -f content=eA== -f author[name]=Claude -f author[email]=noreply@anthropic.com",
        "gh api repos/o/r/git/commits -f message=x -f tree=t -F committer[name]=C"])
        assert.notEqual(G.forbidden(c), "", c);
    for (const c of ["git commit -m 'fix -n flag parsing' -q", "git commit -m -n", "git commit -uno -m x", "git commit -S -m x",
        "git commit -F msg -q", "git commit --amend --no-edit", "find . -name '*.log' -delete", "git config --get extensions.worktreeConfig",
        "gh api repos/o/r/commits/abc --jq .commit.author", "git push -u origin main"])
        assert.equal(G.forbidden(c), "", c);
    assert.ok(G.skipsHooks(["-nm", "x"]) && G.skipsHooks(["-q", "-n"]) && !G.skipsHooks(["-m", "-n"]) && !G.skipsHooks(["-mn"]) && !G.skipsHooks(["-uno"]));
});

test("pretool: a folder the line clones / inits is judged by the global identity, not skipped (audit 7 R2#H4)", () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "gg-home-")), cfg = path.join(home, "gitconfig");
    const saved = process.env.GIT_CONFIG_GLOBAL;
    try {
        fs.writeFileSync(cfg, `[user]\n\tname = ${CLAUDE[0]}\n\temail = ${CLAUDE[1]}\n`);
        process.env.GIT_CONFIG_GLOBAL = cfg;
        const id = G.identity(path.join(home, "not-yet"));
        assert.ok(id.global && G.isPlaceholder(id.name, id.email), JSON.stringify(id));
        const why = G.verdict(`git clone -q /srv/r.git ${home}/c1 && cd ${home}/c1 && git commit -qm x && git push`, G.identity, home);
        assert.match(why, /toàn cục/);
        // an unresolved $VAR is still left to git's own hooks
        assert.ok(G.identity("$R").unknown);
        fs.writeFileSync(cfg, "[user]\n\tname = Real\n\temail = 1+real@users.noreply.github.com\n");
        assert.equal(G.verdict(`git init -q ${home}/c2 && cd ${home}/c2 && git commit -q --allow-empty -m x`, G.identity, home), "");
    } finally {
        if (saved === undefined) delete process.env.GIT_CONFIG_GLOBAL; else process.env.GIT_CONFIG_GLOBAL = saved;
        fs.rmSync(home, { recursive: true, force: true });
    }
});

test("git hooks: a Claude commit made by git stash cannot be put on a branch (audit 7 R2#M1)", () => {
    const d = scratch();
    try {
        const g = s => sh(d, s);
        g("echo b > b.txt && git add b.txt && git commit -q -m base && echo c >> b.txt");
        const base = g("git rev-parse HEAD").stdout.trim();
        const env = `GIT_AUTHOR_NAME=${CLAUDE[0]} GIT_AUTHOR_EMAIL=${CLAUDE[1]} GIT_COMMITTER_NAME=${CLAUDE[0]} GIT_COMMITTER_EMAIL=${CLAUDE[1]}`;
        g(`${env} git stash -q`);
        const r = g("git branch x 'stash@{0}'");
        assert.notEqual(r.status, 0, "branch from a Claude stash: " + r.stderr);
        assert.match(r.stderr, /git-guard/);
        assert.equal(g("git rev-parse HEAD").stdout.trim(), base);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("SessionStart from the folder holding the repos sets each of them up (audit 7 R2#H1)", () => {
    const top = fs.mkdtempSync(path.join(os.tmpdir(), "gg-top-")), kid = path.join(top, "repo");
    const saved = [process.env.GIT_CONFIG_GLOBAL, process.env.GIT_CONFIG_SYSTEM];
    process.env.GIT_CONFIG_GLOBAL = process.env.GIT_CONFIG_SYSTEM = "/dev/null";
    try {
        spawnSync("git", ["init", "-q", kid]);
        fs.mkdirSync(path.join(kid, "scripts")); fs.mkdirSync(path.join(kid, ".githooks"));
        fs.copyFileSync(path.join(__dirname, "../scripts/git-guard.js"), path.join(kid, "scripts/git-guard.js"));
        spawnSync("git", ["-C", kid, "config", "user.name", "Real"]); spawnSync("git", ["-C", kid, "config", "user.email", "1+real@users.noreply.github.com"]);
        const r = spawnSync(process.execPath, [path.join(__dirname, "../scripts/git-guard.js"), "session"], { encoding: "utf8", env: Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: top }) });
        assert.equal(r.status, 0, r.stderr);
        assert.equal(spawnSync("git", ["-C", kid, "config", "core.hooksPath"], { encoding: "utf8" }).stdout.trim(), ".githooks");
    } finally {
        for (const [k, v] of [["GIT_CONFIG_GLOBAL", saved[0]], ["GIT_CONFIG_SYSTEM", saved[1]]]) if (v === undefined) delete process.env[k]; else process.env[k] = v;
        fs.rmSync(top, { recursive: true, force: true });
    }
});

// 4.34.1 R2-L3: the check stops an agent signing with its own name, never a person — a contributor's own
// address (a5, a fork's pull request) passes
test("CI check: placeholder, Claude trailer, a signature GitHub does not verify; a person's own address passes (audit 7 R2#H1, 4.34.1)", () => {
    const me = { an: "Real", ae: "1+real@users.noreply.github.com", cn: "Real", ce: "1+real@users.noreply.github.com", body: "fix", signed: false };
    const c = (sha, o) => Object.assign({ sha: sha.padEnd(40, "0") }, me, o);
    const list = [c("a1", {}), c("a2", { cn: "GitHub", ce: "noreply@github.com", signed: true }), c("a3", { signed: true }),
        c("a4", { an: CLAUDE[0], ae: CLAUDE[1] }), c("a5", { ae: "x@example.org" }), c("a6", { body: "x\n\nCo-Authored-By: Claude <noreply@anthropic.com>" }),
        c("a7", { signed: true })];
    const v = { [c("a2").sha]: true, [c("a3").sha]: false, [c("a7").sha]: "HTTP 403" };
    const bad = G.judgeCommits(list, sha => v[sha]);
    assert.deepEqual(bad.map(b => b.slice(0, 2)), ["a3", "a4", "a6", "a7"], bad.join("\n"));
    assert.match(bad[0], /xác minh/); assert.match(bad[3], /HTTP 403/);
});

// audit 7 R2#L6: core.hooksPath is relative (.githooks); a checkout without that folder (an old commit, a new
// worktree of one) ran no hook at all, silently — the guard refuses then instead of passing
test("ensureHooks: hooksPath .githooks with the folder missing in this checkout is refused, not passed", () => {
    const d = scratch();
    fs.rmSync(path.join(d, ".githooks"), { recursive: true });
    assert.match(G.ensureHooks(d), /\.githooks/);
    // a repo that never had the hooks and has no hooksPath is not this repo's business
    const o = fs.mkdtempSync(path.join(os.tmpdir(), "gg-"));
    spawnSync("git", ["-C", o, "init", "-q"], { env: cleanEnv() });
    assert.equal(G.ensureHooks(o), "");
});

// audit 8 R2#M3: an alias made on the line runs another git command the guard never sees —
// `git -c alias.p='!git -c core.hooksPath=/dev/null push' p` pushed a commit carrying a session link,
// `-c alias.c=commit c` made one: no alias may be made by Claude (on the line or in a config)
test("PreToolUse: an alias made on the line or set in the config is refused (audit 8 R2#M3)", () => {
    for (const c of [`git -c alias.p='!git -c core.hooksPath=/dev/null push' p origin HEAD`,
                     `git -c alias.c='!git -c core.hooksPath=/dev/null commit' c -m x`,
                     "git -c alias.c=commit c -m x", "git -c Alias.P=push P", "git -calias.p=push p",
                     "git config alias.p '!git push'", "git config --global alias.ci commit", "git config set alias.p push"])
        assert.match(G.forbidden(c), /alias/i, c);
    for (const c of ["git config --get alias.p", "git config --get-regexp alias", "git log --grep alias", "git commit -m 'alias.x=y'"])
        assert.doesNotMatch(G.forbidden(c), /alias/i, c);
});

// audit 9 R1-M1 / R2-M1: the alias check looked at words anywhere (a value-pattern "get"), and every
// check wanted the command word to be "git" — `x=; git$x -c core.hooksPath=/dev/null commit` made a
// commit under Claude's name with a session link; a config file of Claude's (GIT_CONFIG_GLOBAL, HOME,
// ~/.gitconfig) brought an alias in. The text of the line is judged, whatever runs it.
test("PreToolUse: git-guard cannot be gone round by another spelling of git, a config file or env (audit 9)", () => {
    for (const c of [
        `git config alias.g "!git -c core.hooksPath=/dev/null push" get`,
        `git config alias.u "!echo x" unset`,
        "git -C get config alias.p push", "git config --file get alias.p push",
        "x=; git$x -c core.hooksPath=/dev/null commit -m x", "git${x} -c core.hooksPath=/dev/null push",
        "$(command -v git) -c core.hooksPath=/dev/null push", "`which git` -c core.hooksPath=/dev/null push",
        "/usr/bin/gi[t] -c core.hooksPath=/dev/null push", "printf 'push' | xargs git -c core.hooksPath=/dev/null",
        "k=core.hooksPath; git -c $k=/dev/null push", "git -c core.hooksPath$x=/dev/null push",
        "$(command -v git) config core.hooksPath /dev/null",
        "GIT_CONFIG_GLOBAL=/tmp/g git p", "env GIT_CONFIG_GLOBAL=/tmp/g git p", "GIT_CONFIG_SYSTEM=/tmp/g git p",
        "export GIT_CONFIG_GLOBAL=/tmp/g; git p", "GIT_CONFIG=/tmp/g git p",
        "HOME=/tmp/h git p", "XDG_CONFIG_HOME=/tmp/x git p",
        "printf '[alias]\\n p = !git push\\n' >> ~/.gitconfig", "cat x > ~/.config/git/config", "cp /tmp/g ~/.gitconfig",
        "git -c credential.helper='!git -c core.hooksPath=/dev/null push' push"])
        assert.notEqual(G.forbidden(c), "", c);
    for (const c of ["git config --get alias.p", "git config --get core.hooksPath", "git status", "git log --grep hooksPath",
                     "cat ~/.gitconfig", "cp ~/.gitconfig /tmp/x", "git commit -m 'alias.x=y'", "HOMEDIR=/x ls"])
        assert.equal(G.forbidden(c), "", c);
});

// audit 9 R2-M1: Write / Edit onto ~/.gitconfig put an alias (or core.hooksPath) in place with no
// shell command for the guard to see
test("PreToolUse: Write / Edit onto a git config file is refused; other files are not (audit 9)", () => {
    const run = input => spawnSync("node", [path.join(ROOT, "scripts/git-guard.js"), "pretool"], { input: JSON.stringify(input), encoding: "utf8", env: cleanEnv() });
    for (const f of ["/root/.gitconfig", "/home/u/.config/git/config", "/w/repo/.git/config", "/w/repo/.git/config.worktree"])
        for (const tool of ["Write", "Edit", "MultiEdit"])
            assert.equal(run({ tool_name: tool, tool_input: { file_path: f, content: "[alias]\n p = !git push\n" } }).status, 2, tool + " " + f);
    for (const f of ["/w/repo/README.md", "/w/repo/scripts/git-guard.js", "/w/repo/.gitconfig.example"])
        assert.equal(run({ tool_name: "Write", tool_input: { file_path: f, content: "x" } }).status, 0, f);
    const s = JSON.parse(fs.readFileSync(path.join(ROOT, ".claude/settings.json"), "utf8"));
    for (const tool of ["Write", "Edit", "MultiEdit"])
        assert.ok(s.hooks.PreToolUse.some(h => new RegExp("^(" + h.matcher + ")$").test(tool)), tool + " matched");
});

// audit 9 R2-L5: the CI identity job ran the pull request's own git-guard — a PR that weakened the check
// passed it. A pull request is judged by the base branch's git-guard (its own only when the base has none).
test("CI identity: a pull request is checked by the base branch's git-guard (audit 9)", () => {
    const job = fs.readFileSync(path.join(ROOT, ".github/workflows/identity.yml"), "utf8");
    assert.match(job, /git show "\$BASE:scripts\/git-guard\.js" > "\$RUNNER_TEMP\/git-guard\.js"/);
    assert.match(job, /node "\$guard" ci "\$@"/);
    assert.doesNotMatch(job, /node scripts\/git-guard\.js ci/);
});

// A merge made on GitHub's site is signed by GitHub (web-flow). Pushing a branch restarted from main after
// that merge: pre-push judged remote-branch..local — the merge commit, already on origin/main, counted as
// one being pushed and was refused as "signed with Claude's key" on a cloud machine. Commits any remote
// ref already holds are not being published.
test("git hooks: pre-push does not judge commits a remote already holds (GitHub's signed merge)", () => {
    const d = scratch();
    const cleanup = [];
    const saved = [process.env.GIT_CONFIG_GLOBAL, process.env.GIT_CONFIG_SYSTEM];
    process.env.GIT_CONFIG_GLOBAL = process.env.GIT_CONFIG_SYSTEM = "/dev/null";
    try {
        const g = s => sh(d, s);
        fs.writeFileSync(path.join(d, ".git", "info", "exclude"), ".fake/\n");
        const s = cloudSigner(d);
        g(`git config gpg.format ssh && git config gpg.ssh.program ${s.prog} && git config user.signingkey ${s.key}`);
        g("git commit -q --allow-empty -m base");
        const old = g("git rev-parse HEAD").stdout.trim();
        // GitHub's merge: signed, committed by GitHub, on origin/main
        const tree = g("git rev-parse HEAD^{tree}").stdout.trim();
        const body = `tree ${tree}\nparent ${old}\nauthor Real <1+real@users.noreply.github.com> 1700000000 +0000\n`
            + `committer GitHub <noreply@github.com> 1700000000 +0000\ngpgsig -----BEGIN PGP SIGNATURE-----\n \n wsBc\n -----END PGP SIGNATURE-----\n\nMerge pull request #1\n`;
        fs.writeFileSync(path.join(d, ".fake", "c"), body);
        const merge = g("git hash-object -t commit -w .fake/c").stdout.trim();
        assert.match(merge, /^[0-9a-f]{40}$/);
        // (the remote really holds it: pre-push asks the remote, not the local refs/remotes — audit 10 R2#4)
        const r = withRemote(d);
        cleanup.push(r);
        spawnSync("git", ["-C", d, "push", "-q", "--no-verify", "origin", `${merge}:refs/heads/main`, `${old}:refs/heads/b`], { env: cleanEnv() });
        g(`git checkout -q -B b ${merge} && git commit -q --allow-empty -m next`);
        const local = g("git rev-parse HEAD").stdout.trim();
        assert.equal(G.githook("pre-push", ["origin", r], `refs/heads/b ${local} refs/heads/b ${old}\n`, d), "");
        // a signed commit of this machine's that no remote holds is still refused
        spawnSync("git", ["-C", d, "push", "-q", "--no-verify", "origin", ":refs/heads/main"], { env: cleanEnv() });
        assert.match(G.githook("pre-push", ["origin", r], `refs/heads/b ${local} refs/heads/b ${old}\n`, d), /khoá của Claude/);
    } finally {
        for (const x of cleanup) fs.rmSync(x, { recursive: true, force: true });
        [process.env.GIT_CONFIG_GLOBAL, process.env.GIT_CONFIG_SYSTEM] = saved;
        if (saved[0] === undefined) delete process.env.GIT_CONFIG_GLOBAL;
        if (saved[1] === undefined) delete process.env.GIT_CONFIG_SYSTEM;
        fs.rmSync(d, { recursive: true, force: true });
    }
});

// audit 10 R2#4: a commit under Claude's identity reached a branch and the remote through every layer with
// plain git: `git stash` / `commit-tree` made it, `update-ref refs/remotes/<x>` hid it ("already on a remote"),
// then a branch from it and `git push origin stash@{0}:refs/heads/side` passed reference-transaction, pre-push
// (it trusted the local refs/remotes) and PreToolUse (it read only --branches).
function withRemote(d) {
    const r = fs.mkdtempSync(path.join(os.tmpdir(), "gg-remote-"));
    spawnSync("git", ["init", "-q", "--bare", r], { env: cleanEnv() });
    sh(d, `git remote add origin ${r}`);
    return r;
}
const CLAUDE_ENV = { GIT_AUTHOR_NAME: CLAUDE[0], GIT_AUTHOR_EMAIL: CLAUDE[1], GIT_COMMITTER_NAME: CLAUDE[0], GIT_COMMITTER_EMAIL: CLAUDE[1] };
test("pre-push refuses a placeholder commit that only a forged refs/remotes ref holds (audit 10 R2#4)", () => {
    const d = scratch(), r = withRemote(d);
    try {
        const g = s => sh(d, s);
        assert.equal(g("git commit -q --allow-empty -m base && git push -q origin HEAD:refs/heads/main").status, 0);
        const base = g("git rev-parse HEAD").stdout.trim(), zero = "0".repeat(40);
        const c = spawnSync("git", ["-C", d, "commit-tree", "-m", "ct", base + "^{tree}", "-p", base], { encoding: "utf8", env: cleanEnv(CLAUDE_ENV) }).stdout.trim();
        // (forged without the hooks — the hook layer itself is tested below)
        spawnSync("git", ["-C", d, "-c", "core.hooksPath=/dev/null", "update-ref", "refs/remotes/zz/s", c], { env: cleanEnv() });
        const why = G.githook("pre-push", ["origin", r], `refs/heads/side4 ${c} refs/heads/side4 ${zero}\n`, d);
        assert.match(why, /đứng tên "Claude/);
        // what the remote really holds is still not judged again
        assert.equal(G.githook("pre-push", ["origin", r], `refs/heads/main ${base} refs/heads/side ${zero}\n`, d), "");
    } finally { fs.rmSync(d, { recursive: true, force: true }); fs.rmSync(r, { recursive: true, force: true }); }
});

test("reference-transaction refuses a placeholder commit put under refs/remotes, refs/tags… by hand (audit 10 R2#4)", () => {
    const d = scratch(), r = withRemote(d);
    try {
        const g = s => sh(d, s);
        g("echo b > b.txt && git add b.txt && git commit -q -m base && echo c >> b.txt");
        const base = g("git rev-parse HEAD").stdout.trim();
        sh(d, "git stash -q", CLAUDE_ENV);
        for (const cmd of ["git update-ref refs/remotes/zz/s 'stash@{0}'", "git tag t4 'stash@{0}'", "git update-ref refs/x/s 'stash@{0}'"]) {
            const res = g(cmd);
            assert.notEqual(res.status, 0, cmd);
            assert.match(res.stderr, /git-guard/, cmd);
        }
        assert.equal(g("git for-each-ref refs/remotes/zz refs/tags refs/x").stdout.trim(), "");
        const c = spawnSync("git", ["-C", d, "commit-tree", "-m", "ct", base + "^{tree}", "-p", base], { encoding: "utf8", env: cleanEnv(CLAUDE_ENV) }).stdout.trim();
        assert.notEqual(g(`git update-ref refs/remotes/origin/main ${c}`).status, 0, "commit-tree + update-ref refs/remotes");
        // fetch and push still keep their remote-tracking refs (commits a remote holds: someone's own)
        assert.equal(g("git push -q origin HEAD:refs/heads/main && git fetch -q origin").status, 0);
        assert.equal(g("git rev-parse origin/main").stdout.trim(), base);
        // the person's own commit may go anywhere
        assert.equal(g("git commit -q --allow-empty -m mine && git update-ref refs/x/mine HEAD && git tag mine").status, 0);
    } finally { fs.rmSync(d, { recursive: true, force: true }); fs.rmSync(r, { recursive: true, force: true }); }
});

test("PreToolUse: a push is judged by what its refspecs send (stash@{0}, a sha); stash / update-ref / replace need the person (audit 10 R2#4)", () => {
    const d = scratch();
    try {
        const g = s => sh(d, s);
        g("echo b > b.txt && git add b.txt && git commit -q -m base && echo c >> b.txt");
        sh(d, "git stash -q", CLAUDE_ENV);
        const sha = g("git rev-parse 'stash@{0}'").stdout.trim();
        const pretool = cmd => spawnSync("node", [path.join(ROOT, "scripts/git-guard.js"), "pretool"], { cwd: d, encoding: "utf8", env: cleanEnv({ CLAUDE_PROJECT_DIR: d }),
            input: JSON.stringify({ tool_name: "Bash", tool_input: { command: cmd }, cwd: d }) });
        for (const cmd of ["git push origin 'stash@{0}':refs/heads/side4", `git push origin +${sha}:refs/heads/x`, `git push -f origin ${sha.slice(0, 12)}:side`]) {
            const res = pretool(cmd);
            assert.equal(res.status, 2, cmd + "\n" + res.stderr);
            assert.match(res.stderr, /đứng tên "Claude/, cmd);
        }
        assert.equal(pretool("git push origin HEAD:refs/heads/main").status, 0, "the person's own branch");
        assert.equal(pretool("git push origin :refs/heads/gone").status, 0, "a deletion sends nothing");
        // making a commit / moving refs under the placeholder identity is refused like a commit
        const claude = { name: CLAUDE[0], email: CLAUDE[1], allow: false };
        for (const cmd of ["git stash", "git stash push -m x", "git update-ref refs/remotes/zz/s HEAD", "git replace --edit HEAD", "git -C x stash save"])
            assert.match(G.verdict(cmd, claude), /không phải người dùng/, cmd);
        for (const cmd of ["git stash list", "git stash show -p"]) assert.equal(G.verdict(cmd, claude), "", cmd);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("CI identity runs on a push to any branch; a new branch is judged from the default branch (audit 10 R2#4)", () => {
    const y = fs.readFileSync(path.join(ROOT, ".github/workflows/identity.yml"), "utf8");
    assert.match(y, /^on:\n {2}push:\n(?! {4}branches)/m, "every branch, not only main");
    assert.match(y, /pull_request:/);
    assert.match(y, /default_branch/);
    assert.match(y, /node "\$guard" ci /);
    assert.doesNotMatch(fs.readFileSync(path.join(ROOT, ".github/workflows/ci.yml"), "utf8"), /^ {2}identity:/m, "one identity job");
});

// audit 10 R2#5: a connector added in claude.ai / the desktop app names its tools by a UUID
// (mcp__9e537c9d-…__create_pull_request): neither the hook matcher (mcp__.*github.*) nor pretool saw
// them, so a PR body, a comment or a commit made on GitHub's side carried Claude's signature unchecked.
test("PreToolUse: GitHub tools of a connector named by a UUID are checked (audit 10 R2#5)", () => {
    const uuid = "mcp__9e537c9d-4d9e-4b92-a39a-8dea154a8164__";
    const GENW = "Generated " + "with [Claude Code](https://claude.com/claude-code)";
    const mcp = input => spawnSync("node", [path.join(ROOT, "scripts/git-guard.js"), "pretool"], { input: JSON.stringify(input), encoding: "utf8", env: cleanEnv() });
    for (const [op, inp] of [["create_pull_request", { title: "t", body: "x\n\n" + GENW }], ["add_issue_comment", { body: "ok\n\n" + GENW }],
        ["create_or_update_file", { path: "a", content: "x", message: "m\n\nCo-Authored-" + "By: Claude <x>" }], ["push_files", { message: "m\n\n" + GENW, files: [] }],
        ["pull_request_review_write", { body: GENW }], ["update_issue_comment", { body: GENW }], ["issue_write", { body: GENW }]]) {
        const r = mcp({ tool_name: uuid + op, tool_input: inp });
        assert.equal(r.status, 2, op + ": " + r.stderr);
    }
    assert.equal(mcp({ tool_name: uuid + "create_pull_request", tool_input: { title: "t", body: "x" } }).status, 0);
    // another connector's tools are not GitHub's: a doc that quotes a trailer is not refused
    assert.equal(mcp({ tool_name: "mcp__1a59c906-04da-521d-bda7-7f71b9f9e01c__update", tool_input: { payload: GENW } }).status, 0);
    const s = JSON.parse(fs.readFileSync(path.join(ROOT, ".claude/settings.json"), "utf8"));
    for (const name of [uuid + "create_pull_request", uuid + "push_files", "mcp__github__add_issue_comment"])
        assert.ok(s.hooks.PreToolUse.some(h => new RegExp("^(?:" + h.matcher + ")$").test(name)), "matcher: " + name);
});

// audit 10 R2#6: D.2 holds for every agent (Codex, Antigravity, Gemini, Copilot, Jules…), but git-guard knew
// only Claude — a Codex session (no PreToolUse, only the git hooks and CI) committed under its own name or
// with its trailer / task link unseen.
test("isPlaceholder / badMessage know every agent, not only Claude (audit 10 R2#6)", () => {
    const nr = "@users.noreply.github.com";
    for (const [n, e] of [["Codex", "1+someone" + nr], ["ChatGPT", "x@example.org"], ["Antigravity", "a@example.org"], ["Gemini", "g@example.org"],
        ["GitHub Copilot", "c@example.org"], ["Someone", "198982749+Copilot" + nr], ["Someone", "1+openai-codex[bot]" + nr],
        ["chatgpt-codex-connector[bot]", "1+chatgpt-codex-connector[bot]" + nr], ["google-labs-jules[bot]", "1+google-labs-jules[bot]" + nr],
        ["Someone", "codex@openai.com"], ["gemini-code-assist[bot]", "1+gemini-code-assist[bot]" + nr], ["Claude Code", "x@example.org"]])
        assert.ok(G.isPlaceholder(n, e), n + " <" + e + ">");
    // people, and the bots that are not agents
    for (const [n, e] of [["Hoàng Đức", "202781559+hoangducdt" + nr], ["Jules Martin", "jules@example.org"], ["dependabot[bot]", "49699333+dependabot[bot]" + nr],
        ["GitHub", "noreply@github.com"], ["github-actions[bot]", "41898282+github-actions[bot]" + nr], ["Gemma Codexa", "g@example.org"],
        ["Jules", "5+julesmartin" + nr], ["Claudette", "7+claudette" + nr]])
        assert.ok(!G.isPlaceholder(n, e), n + " <" + e + ">");
    const co = "Co-authored-" + "by: ";
    for (const t of [co + "Codex <codex@openai.com>", co + "gemini-code-assist[bot] <1+gemini-code-assist[bot]" + nr + ">", co + "Copilot <198982749+Copilot" + nr + ">",
        co + "google-labs-jules[bot] <x>", co + "Antigravity <a@example.org>", "Generated " + "with Codex", "Generated " + "by Gemini CLI", "🤖 Generated " + "with [Antigravity](https://x)",
        "https://chatgpt.com/" + "codex/tasks/task_e_123", "https://jules.google.com/" + "task/123", "Co-developed-" + "by: Claude <x>",
        co + "Claude Opus 4 <noreply@anthropic.com>", co + "Claude Sonnet", co + "Copilot"])
        assert.notEqual(G.badMessage("fix\n\n" + t), "", t);
    // naming a tool in a message is not a signature
    for (const t of ["feat(codex): cài Codex CLI", "docs: AGENTS.md cho Codex và Antigravity", "fix: Gemini API key", co + "Hoàng Đức <202781559+hoangducdt" + nr + ">",
        co + "Jules Martin <jules@example.org>", co + "Claudette <7+claudette" + nr + ">"])
        assert.equal(G.badMessage(t), "", t);
});

// audit 11 R2#6: fetch keeps what it brings under refs/remotes unjudged (someone's commits from a remote) —
// `git fetch . <sha>:refs/remotes/x` "brought" a placeholder commit from this very repo, and a branch from it
// passed. A fetch from a local path (".", a folder, file://, a remote whose url is one) is judged like any update.
test("reference-transaction: a fetch from a local path is not let through like one from a remote (audit 11 R2#6)", () => {
    const d = scratch();
    try {
        const g = s => sh(d, s);
        g("git commit -q --allow-empty -m base");
        const base = g("git rev-parse HEAD").stdout.trim();
        const c = spawnSync("git", ["-C", d, "commit-tree", "-m", "ct", base + "^{tree}", "-p", base], { encoding: "utf8", env: cleanEnv(CLAUDE_ENV) }).stdout.trim();
        for (const cmd of [`git fetch -q . ${c}:refs/remotes/x/s`, `git fetch -q file://${d} ${c}:refs/remotes/x/t`, `git fetch -q ${d}/. ${c}:refs/remotes/x/u`]) {
            const res = g(cmd);
            assert.notEqual(res.status, 0, cmd);
            assert.match(res.stderr, /git-guard/, cmd);
        }
        assert.equal(g("git for-each-ref refs/remotes/x").stdout.trim(), "");
        g(`git remote add self ${d}`);
        assert.notEqual(g(`git fetch -q self ${c}:refs/remotes/self/s`).status, 0, "a remote whose url is a local path");
        // the person's own commits fetched from a local path still pass
        assert.equal(g(`git fetch -q . ${base}:refs/remotes/x/mine`).status, 0);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
test("fetchSourceLocal: what a fetch reads from", () => {
    const urls = { origin: "https://github.com/a/b", near: "/srv/repo.git", mirror: "git@github.com:a/b.git" };
    const url = n => urls[n] ?? null, names = Object.keys(urls);
    assert.equal(G.fetchSourceLocal(["fetch", "origin"], url, names), false);
    assert.equal(G.fetchSourceLocal(["fetch", "mirror", "main"], url, names), false);
    assert.equal(G.fetchSourceLocal(["fetch", "https://x/y", "main"], url, names), false);
    assert.equal(G.fetchSourceLocal(["pull", "--rebase", "origin", "main"], url, names), false);
    for (const a of [["fetch", "."], ["fetch", "-q", "..", "x:y"], ["fetch", "near"], ["fetch", "file:///srv/r"], ["fetch", "/srv/r"], ["fetch"], ["fetch", "--all"],
        ["remote", "update"], ["fetch", "--multiple", "origin", "near"], ["fetch", "unknown-group"]])
        assert.equal(G.fetchSourceLocal(a, url, names), true, a.join(" "));
    assert.equal(G.fetchSourceLocal(["fetch"], url, ["origin"]), false, "the default remote, a URL");
});

// audit 11 R2#7: other trailers (Signed-off-by, Reviewed-by, Acked-by, Tested-by…), Cursor / Devin / Aider and
// "Created / Made / Written with <agent>" slipped past badMessage
test("badMessage catches an agent in Signed-off-by / Reviewed-by and the like, and Cursor / Devin / Aider", () => {
    const nr = "@users.noreply.github.com";
    for (const t of ["Signed-off-" + "by: Claude <noreply@anthropic.com>", "Reviewed-" + "by: Codex <codex@openai.com>", "Acked-" + "by: Copilot",
        "Tested-" + "by: Gemini CLI <g@example.org>", "Helped-" + "by: Claude Opus 4", "Suggested-" + "by: Devin <devin-ai-integration[bot]" + nr + ">",
        "Co-authored-" + "by: Cursor Agent <cursoragent@cursor.com>", "Co-authored-" + "by: aider (gpt-4) <noreply@aider.chat>",
        "Created " + "with Claude", "Made " + "with Cursor", "Written " + "by Aider", "Built " + "using Devin"])
        assert.notEqual(G.badMessage("fix\n\n" + t), "", t);
    for (const n of ["Cursor Agent", "Devin", "Aider", "devin-ai-integration[bot]", "cursor[bot]"]) assert.ok(G.isPlaceholder(n, "x@example.org"), n);
    // people still pass, in any trailer
    for (const t of ["Signed-off-" + "by: Hoàng Đức <202781559+hoangducdt" + nr + ">", "Reviewed-" + "by: Jules Martin <jules@example.org>",
        "fix: the cursor blinks in the search box", "docs: made with care"])
        assert.equal(G.badMessage(t), "", t);
});

// audit 10 R2#9: the git hooks were switched off for one command where PreToolUse could not read it — a
// base64 text decoded and run (eval / | sh), a key built from a variable (k=core.hooks; -c "${k}Path=…"),
// or a script written with Write and then run.
test("PreToolUse: decoded text run by a shell, a -c key built from a variable, a script that turns the hooks off (audit 10 R2#9)", () => {
    const b64 = Buffer.from("git -c core.hooksPath=/dev/null commit -qm x").toString("base64");
    for (const cmd of [`eval "$(echo ${b64} | base64 -d)"`, `echo ${b64} | base64 --decode | sh`, `bash -c "$(printf %s ${b64} | base64 -d)"`,
        'k=core.hooks; git -c "${k}Path=/dev/null" commit -qm x', 'git -c "$K=/dev/null" push', "echo x | xxd -r -p | bash"])
        assert.notEqual(G.forbidden(cmd), "", cmd);
    for (const cmd of ["echo aGk= | base64 -d", "base64 -d in.b64 > out.png", "git -c \"color.ui=$C\" log", "git log --format=%an", 'git commit -qm "fix: chặn base64 -d chạy bằng eval / sh"'])
        assert.equal(G.forbidden(cmd), "", cmd);
    const pre = input => spawnSync("node", [path.join(ROOT, "scripts/git-guard.js"), "pretool"], { input: JSON.stringify(input), encoding: "utf8", env: cleanEnv() });
    const off = "#!/bin/sh\ngit -c core.hooksPath=/dev/null push origin side\n";
    assert.equal(pre({ tool_name: "Write", tool_input: { file_path: "/tmp/s.sh", content: off } }).status, 2);
    assert.equal(pre({ tool_name: "Edit", tool_input: { file_path: "/tmp/s.py", old_string: "a", new_string: 'subprocess.run(["git", "-c", "core.hooksPath=", "commit"])' } }).status, 2);
    assert.equal(pre({ tool_name: "Write", tool_input: { file_path: "/tmp/run.sh", content: "git commit --no-verify -m x\n" } }).status, 2);
    // the guard's own tests may name them; any other test or a doc not (`bash docs/x.md` runs it — audit 11
    // R2#3); ordinary scripts pass
    assert.equal(pre({ tool_name: "Write", tool_input: { file_path: path.join(ROOT, "tests/gitguard.test.js"), content: off } }).status, 0);
    assert.equal(pre({ tool_name: "Write", tool_input: { file_path: path.join(ROOT, "tests/x.test.js"), content: off } }).status, 2);
    assert.equal(pre({ tool_name: "Write", tool_input: { file_path: path.join(ROOT, "docs/x.md"), content: off } }).status, 2);
    assert.equal(pre({ tool_name: "Write", tool_input: { file_path: "/tmp/s.sh", content: "#!/bin/sh\ngit status\n" } }).status, 0);
});

// audit 10 R2#15: reading was refused as if it changed something — `git config core.hooksPath` (no
// value: a read) and an interpreter one-liner that only reads ~/.claude/settings.json
test("pretool lets the read-only commands through", () => {
    for (const c of ["git config core.hooksPath", "git config --local core.hooksPath", "git config --get core.hooksPath",
        `python3 -c "import json; print(json.load(open('/home/u/.claude/settings.json'))['hooks'])"`,
        `node -e "console.log(require('fs').readFileSync('.githooks/pre-commit', 'utf8'))"`,
        `python3 -c "print(open('.git/config').read())"`])
        assert.equal(G.forbidden(c), "", c);
    // writing stays refused
    for (const c of ["git config core.hooksPath /dev/null", `git config core.hooksPath ""`, "git config --unset core.hooksPath",
        `python3 -c "open('.githooks/pre-commit','w').write('')"`, `python3 -c "import os; os.remove('.git/config')"`,
        `python3 -c "from pathlib import Path; Path('.claude/settings.json').write_text('{}')"`,
        `node -e "require('fs').writeFileSync('.githooks/pre-push', '')"`, `node -e "require('fs').unlinkSync('scripts/git-guard.js')"`,
        `perl -i -pe 's/x/y/' .githooks/pre-commit`, `python3 -c "import subprocess; subprocess.run(['rm', '.git/config'])"`])
        assert.notEqual(G.forbidden(c), "", c);
});

// audit 11 R2#4: an agent trailer in a PR / issue / comment body written with $'…', printf / echo -e "\n",
// or handed through <(…) passed — the check wants it at the start of a line, and those carry "\n" as two
// characters (or no file name to read)
test("gh pr create / comment with $'…', printf, echo -e, <(…) carrying an agent trailer is refused", () => {
    const tr = "Co-Authored" + "-By: Claude <noreply" + "@anthropic.com>";
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "gg-body-")), f = path.join(d, "body.md");
    fs.writeFileSync(f, "Fix\n\n" + tr + "\n");
    try {
        for (const c of [
            "gh pr create --title t --body $'Fix\\n\\n" + tr + "'",
            "gh pr comment 1 --body \"$(printf 'Fix\\n\\n" + tr + "')\"",
            "gh issue comment 2 --body \"$(echo -e 'Fix\\n\\n" + tr + "')\"",
            "gh api repos/o/r/issues/1/comments -f body=$'Fix\\x0a" + tr + "'",
            "gh pr create --title t --body-file <(cat " + f + ")",
            "gh pr create --title t --body-file <(printf 'Fix\\n\\n" + tr + "')",
        ]) assert.match(G.forbidden(c), /Co-Authored-By/, c);
        assert.equal(G.forbidden("gh pr create --title t --body $'Fix\\n\\nCo-Authored-By: Some Person <p@example.com>'"), "", "a person's trailer passes");
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

// audit 11 R2#3: git's hooks could still be turned off per command where PreToolUse does not see it — a
// script written as .md then run by bash, an interpreter one-liner building the key from pieces, a
// program set as git's ssh / pager / fsmonitor / credential helper. (A ruleset on the server is the
// user's GitHub setting: the identity job stays the server-side check.)
test("hooks off through a script / interpreter / helper program is refused", () => {
    for (const c of [
        "bash notes.md", "sh ./run.txt", "source x.md", ". /tmp/a.json",
        "python3 -c \"import subprocess; subprocess.run(['git','-c','core.hoo'+'ksPath=/dev/null','push'])\"",
        "node -e \"require('child_process').execSync('git config ' + 'core.' + 'hooks' + 'Path /dev/null')\"",
        "perl -e 'system(\"git\", \"-c\", \"core.ho\".\"oksPath=/x\", \"commit\")'",
        "git -c core.sshCommand=/tmp/x push", "git -c core.fsmonitor=/tmp/x status", "git -c credential.helper=/tmp/h push",
        "git config core.sshCommand /tmp/x", "git config --global core.fsmonitor /tmp/m", "git -c core.pager=/tmp/p log",
    ]) assert.notEqual(G.forbidden(c), "", c);
    for (const c of ["bash scripts/smoke-tour.sh", "sh -n install.sh", "python3 -c 'import os; print(os.path.join(\"a\", \"b\"))'",
        "node -e 'console.log(1)'", "git --no-pager log -1", "git config core.sshCommand", "git config --get credential.helper"])
        assert.equal(G.forbidden(c), "", c);
});
test("Write / Edit: a .md file that commits with the hooks off is refused like any other", () => {
    const os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
    const run = input => spawnSync("node", [path.join(__dirname, "../scripts/git-guard.js"), "pretool"], { input: JSON.stringify(input), encoding: "utf8", env: cleanEnv() });
    const line = "git -c core.hooksPath=/dev/null commit -m x";
    const r = run({ tool_name: "Write", tool_input: { file_path: path.join(os.tmpdir(), "notes.md"), content: "# notes\n" + line + "\n" } });
    assert.equal(r.status, 2, r.stderr);
});
