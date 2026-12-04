#!/usr/bin/env node
// Commits carry the git identity of the person working, never Claude's own placeholder
// ("Claude <noreply@anthropic.com>", what a cloud session's machine is set up with) unless that
// person allowed it. Claude Code hooks (.claude/settings.json) run it:
//   node scripts/git-guard.js session   SessionStart: placeholder identity → take the linked GitHub
//                                        account (gh api user) as the repo's git identity, or tell
//                                        Claude how to find it (GitHub get_me) / to ask
//   node scripts/git-guard.js pretool   PreToolUse(Bash): refuse a commit/push under the
//                                        placeholder, and any hand-set authorship or Claude trailer
// Allowing the placeholder (only after the person says so): git config gitguard.allowClaudeAuthor true
// The same file lives in hoangducdt-sell and hoangducdt-dot.
"use strict";
const { execFileSync } = require("node:child_process");

const ALLOW_KEY = "gitguard.allowClaudeAuthor";

function isPlaceholder(name, email) {
    const n = String(name || "").trim(), e = String(email || "").trim();
    return !n || !e || /^claude$/i.test(n) || /@anthropic\.com$/i.test(e);
}

const path = require("node:path");

// The shell commands of a line as word lists: split on unquoted ; & | newlines ( ) ` and $( ;
// quotes removed. Every quoted string is ALSO read as a command of its own — `bash -c '…'`,
// `"$(git …)"`, `xargs sh -c "…"` hide the real command there (audit 3 R2#3).
function segments(cmd) {
    const out = [], s = String(cmd || "");
    let words = [], w = null, q = "", qbuf = "";
    const endWord = () => { if (w !== null) words.push(w); w = null; };
    const endSeg = () => { endWord(); if (words.length) out.push(words); words = []; };
    for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (q) {
            if (c === q) { if (q === '"' || q === "'") out.push(...segments(qbuf)); q = ""; continue; }
            if (q === '"' && c === "\\" && i + 1 < s.length) { w += s[++i]; qbuf += s[i]; continue; }
            w += c; qbuf += c; continue;
        }
        if (c === "'" || c === '"') { q = c; qbuf = ""; if (w === null) w = ""; continue; }
        if (c === "\\" && i + 1 < s.length) { w = (w ?? "") + s[++i]; continue; }
        // a here-document's body is data, not commands: skip to its end marker
        const hd = c === "<" && /^<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1/.exec(s.slice(i));
        if (hd) {
            endSeg();
            const nl = s.indexOf("\n", i), ends = new RegExp("^\\t*" + hd[2] + "$", "m");
            out.push(...segments(s.slice(i + hd[0].length, nl < 0 ? s.length : nl)));   // rest of the line: still commands
            if (nl < 0) { i = s.length; continue; }
            const m = ends.exec(s.slice(nl + 1));
            i = m ? nl + 1 + m.index + m[0].length : s.length;
            continue;
        }
        if (c === "$" && s[i + 1] === "(") { endSeg(); i++; continue; }
        if (/[;&|\n()`]/.test(c)) { endSeg(); continue; }
        if (/\s/.test(c)) { endWord(); continue; }
        w = (w ?? "") + c;
    }
    endSeg();
    return out.map(ws => { ws = ws.slice(); while (ws.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(ws[0])) ws.shift(); return ws; });
}
// Drop what runs a command for another: env/sudo/nohup/timeout/xargs… with their options
const WRAP = /^(env|sudo|doas|command|exec|nohup|time|nice|ionice|xargs|stdbuf|timeout|setsid|chronic)$/;
const WRAP_ARG = /^(-u|-g|-n|-C|-c|-p|-s|-E|-I|-L|-d|--chdir|--user|--group|--adjustment|-k|--kill-after|--signal)$/;
function unwrap(w) {
    w = w.slice();
    for (;;) {
        while (w.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(w[0])) w.shift();
        if (!w.length || !WRAP.test(path.basename(w[0]))) return w;
        const name = path.basename(w.shift());
        while (w.length && w[0].startsWith("-")) { const o = w.shift(); if (WRAP_ARG.test(o) && w.length) w.shift(); }
        if (name === "timeout" && w.length && /^[0-9.]+[smhd]?$/.test(w[0])) w.shift();
    }
}

// Subcommands that make a commit (carry an author) — and push
const MAKES = /^(commit|merge|revert|cherry-pick|am|rebase|pull|commit-tree|notes)$/;
// { kind: "commit"|"push", dir } for each git command of a line; dir: the repo it works on
// (`cd <dir>` earlier in the line, then each `-C <dir>`, resolved against cwd)
function ops(cmd, cwd) {
    const res = [];
    let here = cwd || ".";
    const home = process.env.HOME || "/";
    const at = (base, d) => path.resolve(base, d === "~" ? home : d.startsWith("~/") ? path.join(home, d.slice(2)) : d);
    for (const seg of segments(cmd)) {
        const w = unwrap(seg);
        if (!w.length) continue;
        if (w[0] === "cd") { here = at(here, w[1] || home); continue; }
        if (!/(^|\/)git$/.test(w[0])) continue;
        let i = 1, dir = here;
        while (i < w.length && w[i].startsWith("-")) {
            if (w[i] === "-C" && w[i + 1]) dir = at(dir, w[i + 1]);
            else if (w[i] === "--git-dir" && w[i + 1]) dir = at(dir, w[i + 1]);
            else if (w[i].startsWith("--git-dir=")) dir = at(dir, w[i].slice(10));
            i += /^(-C|-c|--git-dir|--work-tree|--namespace)$/.test(w[i]) ? 2 : 1;
        }
        const sub = w[i] || "", rest = w.slice(i + 1);
        if (sub === "push") res.push({ kind: "push", dir });
        else if (sub === "pull" && rest.includes("--ff-only")) continue;   // fast-forward only: makes no commit
        else if (MAKES.test(sub) || (sub === "tag" && rest.some(a => /^-(a|s|m|F|-annotate|-sign|-message)/.test(a))))
            res.push({ kind: "commit", dir });
    }
    return res;
}
const isCommit = cmd => ops(cmd).some(o => o.kind === "commit");
const isPush = cmd => ops(cmd).some(o => o.kind === "push");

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
// id: { name, email, allow, authors? } for every repo, or dir → that object for the repo a git
// command works on (authors = "name <email>" of the commits a push would send); cwd: the hook's
function verdict(cmd, id, cwd) {
    const f = forbidden(cmd);
    if (f) return f;
    for (const op of ops(cmd, cwd || ".")) {
        const me = typeof id === "function" ? id(op.dir, op.kind) : id;
        if (me.allow) continue;
        const where = typeof id === "function" ? ` (repo ${op.dir})` : "";
        if (op.kind === "commit" && isPlaceholder(me.name, me.email))
            return `Danh tính git${where} đang là "${me.name || "(trống)"} <${me.email || ""}>" — không phải người dùng. ${HOW}`;
        if (op.kind === "push") {
            const bad = (me.authors || []).filter(a => isPlaceholder(a.name, a.email));
            if (bad.length)
                return `Có ${bad.length} commit chưa push${where} đứng tên "${bad[0].name} <${bad[0].email}>". ${HOW} ` +
                    "Sau đó sửa tác giả các commit đó (git rebase --exec 'git commit --amend --no-edit --reset-author') rồi mới push.";
        }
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
    // each git command is judged by the repo it writes to (git -C …, cd … &&), not the cwd
    const why = verdict(cmd, (dir, kind) => Object.assign(identity(dir), kind === "push" ? { authors: unpushed(dir) } : {}), cwd);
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

module.exports = { isPlaceholder, isCommit, isPush, ops, segments, forbidden, verdict, fromGithub };
