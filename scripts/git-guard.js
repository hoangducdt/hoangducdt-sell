#!/usr/bin/env node
// Commits carry the git identity of the person working, never Claude's own placeholder
// ("Claude <noreply@anthropic.com>", what a cloud session's machine is set up with) unless that
// person allowed it. Claude Code hooks (.claude/settings.json) run it:
//   node scripts/git-guard.js session   SessionStart: placeholder identity → take the linked GitHub
//                                        account (gh api user) as the repo's git identity, or tell
//                                        Claude how to find it (GitHub get_me) / to ask
//   node scripts/git-guard.js pretool   PreToolUse(Bash): refuse a commit/push under the
//                                        placeholder, and any hand-set authorship or Claude trailer
// Allowing the placeholder (only after the person says so): git config hoangducdt.allowClaudeAuthor true
// The same file lives in hoangducdt-sell/scripts, hoangducdt-dot/scripts and MultiToolsAvaloniaUI/tools.
"use strict";
const { execFileSync } = require("node:child_process");

const ALLOW_KEY = "hoangducdt.allowClaudeAuthor";

function isPlaceholder(name, email) {
    const n = String(name || "").trim(), e = String(email || "").trim();
    return !n || !e || /^claude$/i.test(n) || /@anthropic\.com$/i.test(e);
}

// The shell commands of a line (split on ; && || | and newlines), each as words without the
// leading VAR=value assignments
function segments(cmd) {
    return String(cmd || "").split(/\n|;|&&|\|\||\|/).map(s => {
        const w = s.trim().split(/\s+/).filter(Boolean);
        while (w.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(w[0])) w.shift();
        return w;
    });
}
// The git subcommand a segment runs ("" when it is not git)
function gitSub(w) {
    if (!w.length || !/(^|\/)git$/.test(w[0])) return "";
    let i = 1;
    while (i < w.length && w[i].startsWith("-")) i += /^(-C|-c|--git-dir|--work-tree|--namespace)$/.test(w[i]) ? 2 : 1;
    return w[i] || "";
}
const runs = (cmd, sub) => segments(cmd).some(w => gitSub(w) === sub);
const isCommit = cmd => runs(cmd, "commit");
const isPush = cmd => runs(cmd, "push");

// Why a command is refused whoever is configured ("" = fine)
function forbidden(cmd) {
    const c = String(cmd || "");
    const gitish = /\bgit\b|\bgh\b/.test(c);
    if (!gitish) return "";
    if (isCommit(c) && /\s--author[=\s]/.test(c)) return "Không tự đặt tác giả (--author): commit đứng tên danh tính git của người đang làm việc.";
    if (/\bgit\b[^\n;&|]*\s-c\s+user\.(name|email)/.test(c)) return "Không tự đặt danh tính bằng -c user.*: dùng git config user.name/user.email của máy.";
    if (/\bGIT_(AUTHOR|COMMITTER)_(NAME|EMAIL)=/.test(c)) return "Không tự đặt danh tính bằng GIT_AUTHOR_*/GIT_COMMITTER_*.";
    if (/Co-Authored-By:[^\n"']*(claude|anthropic)/i.test(c)) return "Không thêm dòng Co-Authored-By: Claude.";
    if (/Generated with \[?Claude/i.test(c)) return "Không thêm dòng \"Generated with Claude\".";
    if (/claude\.ai\/code\/session/i.test(c)) return "Không ghi link phiên Claude vào commit/PR.";
    return "";
}

const HOW = "Lấy danh tính từ tài khoản GitHub đang liên kết: `gh api user` (nếu gh đã đăng nhập) hoặc công cụ GitHub MCP `get_me`, " +
    "rồi `git config user.name \"<name hoặc login>\"` và `git config user.email \"<id>+<login>@users.noreply.github.com\"` (trong repo này). " +
    "Không lấy được thì HỎI người dùng tên/email muốn dùng. Chỉ commit bằng Claude <noreply@anthropic.com> khi người dùng cho phép rõ ràng; " +
    "khi đó chạy `git config " + ALLOW_KEY + " true`.";

// PreToolUse decision for one Bash command: "" = let it run, else the reason it is refused.
// id: { name, email, allow, authors? } — authors = "name <email>" of the commits a push would send
function verdict(cmd, id) {
    const f = forbidden(cmd);
    if (f) return f;
    if (id.allow) return "";
    if (isCommit(cmd) && isPlaceholder(id.name, id.email))
        return `Danh tính git đang là "${id.name || "(trống)"} <${id.email || ""}>" — không phải người dùng. ${HOW}`;
    if (isPush(cmd)) {
        const bad = (id.authors || []).filter(a => isPlaceholder(a.name, a.email));
        if (bad.length)
            return `Có ${bad.length} commit chưa push đứng tên "${bad[0].name} <${bad[0].email}>". ${HOW} ` +
                "Sau đó sửa tác giả các commit đó (git rebase --exec 'git commit --amend --no-edit --reset-author') rồi mới push.";
    }
    return "";
}

// git identity from a GitHub user (gh api user / get_me): the noreply address keeps their email private
function fromGithub(u) {
    if (!u || !u.login || !u.id) return null;
    return { name: u.name || u.login, email: `${u.id}+${u.login}@users.noreply.github.com` };
}

// ── running as a hook ──
function git(cwd, args) {
    try { return execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 5000 }).trim(); }
    catch (e) { return null; }
}
function identity(cwd) {
    return { name: git(cwd, ["config", "user.name"]) || "", email: git(cwd, ["config", "user.email"]) || "",
             allow: git(cwd, ["config", "--type=bool", ALLOW_KEY]) === "true" };
}
// commits on local branches that no remote has yet
function unpushed(cwd) {
    const out = git(cwd, ["log", "--branches", "--not", "--remotes", "--format=%an%x00%ae"]) || "";
    return out.split("\n").filter(Boolean).map(l => { const [name, email] = l.split("\0"); return { name, email }; });
}

function session(cwd) {
    if (git(cwd, ["rev-parse", "--git-dir"]) === null) return;
    const id = identity(cwd);
    if (!isPlaceholder(id.name, id.email) || id.allow) return;
    let gh = null;
    try { gh = fromGithub(JSON.parse(execFileSync("gh", ["api", "user"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 8000 }))); }
    catch (e) { gh = null; }
    if (gh && git(cwd, ["config", "user.name", gh.name]) !== null && git(cwd, ["config", "user.email", gh.email]) !== null) {
        console.log(`[git-guard] Danh tính git của repo này đã được đặt theo tài khoản GitHub đang liên kết: ${gh.name} <${gh.email}>.`);
        return;
    }
    console.log(`[git-guard] Danh tính git hiện là "${id.name || "(trống)"} <${id.email}>", không phải người dùng — commit/push sẽ bị chặn. ${HOW}`);
}

function pretool(input) {
    let j = {};
    try { j = JSON.parse(input || "{}"); } catch (e) { return 0; }
    const cmd = j.tool_input && j.tool_input.command;
    if (!cmd || !/\bgit\b|\bgh\b/.test(cmd)) return 0;
    const cwd = j.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd();
    const id = identity(cwd);
    if (isPush(cmd)) id.authors = unpushed(cwd);
    const why = verdict(cmd, id);
    if (!why) return 0;
    process.stderr.write("[git-guard] " + why + "\n");
    return 2;   // exit 2: Claude Code refuses the tool call and shows Claude the reason
}

if (require.main === module) {
    const mode = process.argv[2];
    const cwd = process.env.CLAUDE_PROJECT_DIR || process.cwd();
    if (mode === "session") session(cwd);
    else if (mode === "pretool") {
        let buf = "";
        process.stdin.on("data", d => { buf += d; });
        process.stdin.on("end", () => { process.exitCode = pretool(buf); });
    }
}

module.exports = { isPlaceholder, isCommit, isPush, forbidden, verdict, fromGithub };
