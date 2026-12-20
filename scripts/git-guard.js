#!/usr/bin/env node
// Commits carry the git identity of the person working, never Claude's own placeholder
// ("Claude <noreply@anthropic.com>", what a cloud session's machine is set up with) unless that
// person allowed it. Claude Code hooks (.claude/settings.json) run it:
//   node scripts/git-guard.js session   SessionStart: placeholder identity → take the linked GitHub
//                                        account (gh api user) as the repo's git identity, or tell
//                                        Claude how to find it (GitHub get_me) / to ask
//   node scripts/git-guard.js pretool   PreToolUse(Bash): refuse a commit/push under the
//                                        placeholder, and any hand-set authorship or Claude trailer
//   node scripts/git-guard.js githook <name> [args]   git's own hooks (.githooks/, core.hooksPath set
//                                        at SessionStart): pre-commit / pre-merge-commit check the
//                                        identity git will write (`git var`), commit-msg the trailers,
//                                        pre-push every commit to be sent, reference-transaction every
//                                        new commit a branch / HEAD is moved to — revert, cherry-pick,
//                                        am, rebase, commit-tree + update-ref run none of the other
//                                        three (audit 5 R2#7). git runs them whatever the command
//                                        looked like (eval, alias, a script, env, npm version…) — the
//                                        PreToolUse reading of the command is only the early word
//                                        (audit 4 R2#2); it also refuses switching them off.
// Allowing the placeholder (only after the person says so, and run by the person — PreToolUse
// refuses Claude setting it): git config gitguard.allowClaudeAuthor true
"use strict";
const { execFileSync } = require("node:child_process");

const ALLOW_KEY = "gitguard.allowClaudeAuthor";
const ALLOWS = /^gitguard\.(allowClaudeAuthor|allowEmail)$/i, ALLOWS_SET = /^gitguard\.(allowClaudeAuthor|allowEmail)=/i;

// An agent's identity, not a person's (AGENTS.md D.2: any agent — audit 10 R2#6): its name, its company's
// address, or its GitHub account / app (<id>+<login>[bot]@users.noreply.github.com). Bots that are not
// agents (dependabot, github-actions) and people whose name only contains such a word are not.
// (Cursor, Devin, Aider: audit 11 R2#7)
const AGENT = "claude|codex|chatgpt|openai|antigravity|gemini|jules|copilot|cursor|devin|aider";
const AGENT_NAME = new RegExp(`^(claude( code)?|(openai )?codex( cli)?|chatgpt|antigravity|gemini( cli| code assist)?|(github )?copilot|cursor( agent)?|devin|aider)$`, "i");
// (a login that IS the agent's, or an app — [bot] — named after one; "julesmartin" is a person)
const AGENT_LOGIN = new RegExp(`^([0-9]+\\+)?((${AGENT})|[a-z-]*(${AGENT})[a-z-]*\\[bot\\])@users\\.noreply\\.github\\.com$`, "i");
const AGENT_BOT = new RegExp(`(${AGENT})[a-z-]*\\[bot\\]$`, "i");
function isPlaceholder(name, email) {
    const n = String(name || "").trim(), e = String(email || "").trim();
    return !n || !e || AGENT_NAME.test(n) || AGENT_BOT.test(n) || /@(anthropic|openai)\.com$/i.test(e) || AGENT_LOGIN.test(e);
}
// a trailer's "Name <email>" (or a bare name) that is an agent: its identity, or a name starting with an
// agent's ("Claude Opus 4"; not "Jules …", a person's first name)
const AGENT_LEAD = /^(claude|codex|chatgpt|openai|antigravity|gemini|copilot|cursor|devin|aider)\b/i;
function agentTrailer(who) {
    const m = /^(.*?)\s*<([^>]*)>/.exec(who);
    const n = (m ? m[1] : who).trim();
    return AGENT_LEAD.test(n) || (m ? isPlaceholder(n, m[2]) && !!n && !!m[2].trim() : AGENT_NAME.test(n) || AGENT_BOT.test(n));
}
// A person's own address goes into public history with every commit: only GitHub's noreply address
// is taken, unless the person allows theirs (git config gitguard.allowEmail true) — cloud sessions
// and web merges brought a real email back after the history reset (audit 5 R2#3).
const EMAIL_KEY = "gitguard.allowEmail";
function isPersonalEmail(email) {
    const e = String(email || "").trim();
    return !!e && !/@users\.noreply\.github\.com$/i.test(e) && !/@anthropic\.com$/i.test(e);
}
const EMAIL_HOW = "Dùng địa chỉ noreply của GitHub: `gh api user` (hoặc GitHub MCP `get_me`) rồi " +
    "`git config user.email \"<id>+<login>@users.noreply.github.com\"`; chỉ khi người dùng cho phép rõ ràng (người dùng tự chạy): `git config " + EMAIL_KEY + " true`.";
const emailWhy = (e, where) => `Email git${where || ""} "${e}" là địa chỉ cá nhân — lịch sử công khai sẽ lộ nó. ${EMAIL_HOW}`;

const path = require("node:path");

// Commit signing by the cloud machine: it signs every commit with Claude's own SSH key
// (user.signingkey under /home/claude/, gpg.ssh.program /tmp/code-sign) — a commit carrying that
// signature is Claude's whoever it is "by", and a Stop hook of the cloud harness then asks to
// re-author it as Claude. SessionStart turns that signing off in the repo, the git hooks refuse a
// commit signed that way, and Claude never changes signing settings (a person's own key: left alone).
function isCloudSigning(cfg) {
    const c = cfg || {};
    return /(^|\/)home\/claude\//.test(String(c.key || "")) || /(^|\/)code-sign$/.test(String(c.program || ""));
}
const SIGN_KEY = /^(commit\.gpgsign|tag\.gpgsign|user\.signingkey|gpg\..+)$/i, SIGN_SET = /^(commit\.gpgsign|tag\.gpgsign|user\.signingkey|gpg\.[^=]+)=/i;
const SIGN_WHY = "Claude không đổi cấu hình ký commit (commit/tag.gpgsign, user.signingkey, gpg.*): máy đám mây ký bằng khoá của Claude — commit phải là của người dùng. Ký bằng khoá riêng: người dùng tự đặt.";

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
            if (c === q) { if (q === '"' || q === "'") out.push(...quoted(segments(qbuf))); q = ""; continue; }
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
            out.push(...segments(s.slice(i + hd[0].length, nl < 0 ? s.length : nl)).map(w => Object.assign(w, { quoted: false })));   // rest of the line: still commands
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
    // (VAR=value words before the command → .env; a quoted string read as a command → .quoted)
    return out.map(ws => {
        const r = ws.slice(), env = {};
        while (r.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(r[0])) { const a = r.shift(), k = a.indexOf("="); env[a.slice(0, k)] = a.slice(k + 1); }
        return Object.assign(r, { env, quoted: !!ws.quoted });
    });
}
const quoted = segs => segs.map(w => Object.assign(w, { quoted: true }));
// a command named by a variable set earlier in the line (g=git; $g commit …) → its value (audit 7 R2#M1)
function named(segs) {
    const vars = {};
    return segs.map(w => {
        if (!w.length) { Object.assign(vars, w.env); return w; }
        const m = /^\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?$/.exec(w[0]);
        if (m && m[1] in vars) { const r = Object.assign(w.slice(), { env: w.env, cd: w.cd, quoted: w.quoted }); r[0] = vars[m[1]]; return r; }
        return w;
    });
}
// the subcommand of a git command (after -C dir / -c k=v / --git-dir …)
function sub(w) {
    let i = 1;
    while (i < w.length && w[i].startsWith("-")) i += /^(-C|-c|--git-dir|--work-tree|--namespace)$/.test(w[i]) ? 2 : 1;
    return w[i] || "";
}
// whether `git commit <args>` skips the hooks: -n alone or in a cluster (-nm, -an, -nothing = -n -o
// -t hing), --no-verify spelled out or cut short; the value of -m / -F / -C / -c / -t / -S… is text
// (audit 7 R2#M1)
const VALUED = "mFCct", ATTACHED = "uS";   // (-u<mode>, -S<keyid>: the rest of the cluster is the value)
function skipsHooks(args) {
    for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === "--") return false;
        if (/^--no-ve(r(i(fy?)?)?)?$/.test(a)) return true;
        if (/^--(message|file|reuse-message|reedit-message|template|author|date|cleanup|trailer|fixup|squash|pathspec-from-file)$/.test(a)) { i++; continue; }
        if (a.startsWith("--") || !/^-[^-]/.test(a)) continue;
        for (let k = 1; k < a.length; k++) {
            if (a[k] === "n") return true;
            if (ATTACHED.includes(a[k])) break;
            if (VALUED.includes(a[k])) { if (k === a.length - 1) i++; break; }
        }
    }
    return false;
}
// Drop what runs a command for another: env/sudo/nohup/timeout/xargs… with their options
const WRAP = /^(env|sudo|doas|command|exec|eval|nohup|time|nice|ionice|xargs|stdbuf|timeout|setsid|chronic)$/;
const WRAP_ARG = /^(-u|-g|-n|-C|-c|-p|-s|-E|-I|-L|-d|--chdir|--user|--group|--adjustment|-k|--kill-after|--signal)$/;
// (.env: the VAR=value of the line and of `env`; .cd: `env -C <dir>`)
function unwrap(seg) {
    const w = seg.slice(), env = Object.assign({}, seg.env);
    let cd = null;
    for (;;) {
        while (w.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(w[0])) { const a = w.shift(), k = a.indexOf("="); env[a.slice(0, k)] = a.slice(k + 1); }
        if (!w.length || !WRAP.test(path.basename(w[0]))) return Object.assign(w, { env, cd, quoted: !!seg.quoted });
        const name = path.basename(w.shift());
        while (w.length && w[0].startsWith("-")) {
            const o = w.shift();
            if (name === "env" && o.startsWith("--chdir=")) cd = o.slice(8);
            else if (WRAP_ARG.test(o) && w.length) { const v = w.shift(); if (name === "env" && (o === "-C" || o === "--chdir")) cd = v; }
        }
        if (name === "timeout" && w.length && /^[0-9.]+[smhd]?$/.test(w[0])) w.shift();
    }
}

// Subcommands that make a commit (carry an author) or point a ref at one — and push. stash makes commits
// under the identity, update-ref / replace put one anywhere (audit 10 R2#4); `stash list|show` only read.
const MAKES = /^(commit|merge|revert|cherry-pick|am|rebase|pull|commit-tree|notes|update-ref|replace)$/;
const STASH_READS = /^(list|show)$/;
// { kind: "commit"|"push", dir } for each git command of a line; dir: the repo it works on
// (`cd <dir>` earlier in the line, `env -C <dir>`, GIT_DIR=, then each `-C <dir>`, resolved against
// cwd; $VAR / ${VAR} from an assignment earlier in the line, else the environment — one left
// unresolved keeps its "$": not a repo, git's own hooks judge it)
function ops(cmd, cwd) {
    const res = [], vars = {};
    let here = cwd || ".";
    const home = process.env.HOME || "/";
    const expand = d => d.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}|\$([A-Za-z_][A-Za-z0-9_]*)/g, (m, a, b) => {
        const k = a || b; return k in vars ? vars[k] : process.env[k] !== undefined ? process.env[k] : m;
    });
    const at = (base, d) => { d = expand(d); return path.resolve(base, d === "~" ? home : d.startsWith("~/") ? path.join(home, d.slice(2)) : d); };
    for (const w of named(segments(cmd).map(unwrap))) {
        if (!w.length) { Object.assign(vars, w.env); continue; }
        if (w[0] === "cd" || w[0] === "pushd") { here = at(here, w[1] || home); continue; }
        if (!/(^|\/)git$/.test(w[0])) continue;
        let i = 1, dir = w.cd ? at(here, w.cd) : here;
        if (w.env.GIT_DIR) dir = at(dir, w.env.GIT_DIR);
        while (i < w.length && w[i].startsWith("-")) {
            if (w[i] === "-C" && w[i + 1]) dir = at(dir, w[i + 1]);
            else if (w[i] === "--git-dir" && w[i + 1]) dir = at(dir, w[i + 1]);
            else if (w[i].startsWith("--git-dir=")) dir = at(dir, w[i].slice(10));
            i += /^(-C|-c|--git-dir|--work-tree|--namespace)$/.test(w[i]) ? 2 : 1;
        }
        const sub = w[i] || "", rest = w.slice(i + 1);
        if (sub === "push") res.push({ kind: "push", dir, refs: pushSources(rest) });
        else if (sub === "stash" && STASH_READS.test(rest[0] || "")) continue;
        else if (sub === "stash") res.push({ kind: "commit", dir });
        else if (sub === "pull" && rest.includes("--ff-only")) continue;   // fast-forward only: makes no commit
        else if (MAKES.test(sub) || (sub === "tag" && rest.some(a => /^-(a|s|m|F|-annotate|-sign|-message)/.test(a))))
            res.push({ kind: "commit", dir });
    }
    return res;
}
// What a push sends, from its arguments: the source of each refspec after the remote ("+src:dst", "src";
// ":dst" deletes: nothing sent); null = the push's default (branches) — --all / --mirror / no refspec
const PUSH_VALUED = /^(--repo|--receive-pack|--exec|-o|--push-option|--signed|--recurse-submodules)$/;
function pushSources(args) {
    const pos = [];
    let all = false;
    for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === "--") { pos.push(...args.slice(i + 1)); break; }
        if (/^(--all|--mirror|--branches|--tags)$/.test(a)) all = true;
        if (a.startsWith("-")) { if (PUSH_VALUED.test(a)) i++; continue; }
        pos.push(a);
    }
    if (all || pos.length < 2) return null;
    return pos.slice(1).map(r => r.replace(/^\+/, "").split(":")[0]).filter(Boolean);
}
const isCommit = cmd => ops(cmd).some(o => o.kind === "commit");
const isPush = cmd => ops(cmd).some(o => o.kind === "push");

// Claude trailers / session links in a commit message or PR text ("" = none)
function badMessage(text) {
    const c = String(text || "");
    // (any agent, not only Claude — audit 10 R2#6; a trailer naming a person passes)
    // (Signed-off / Reviewed / Acked / Tested / Helped / Suggested too — audit 11 R2#7)
    for (const tr of c.matchAll(/^(Co-Authored|Co-Developed|Assisted|Generated|Signed-off|Reviewed|Acked|Tested|Helped|Suggested)-By:[ \t]*([^\n]*)/gim))
        if (agentTrailer(tr[2])) return `Không thêm dòng ${tr[1]}-By của agent (${tr[2].trim()}).`;
    // (with / by, a markdown link or not; a cloud project adds a thread link and "Requested by **name**"
    // — audit 5 R2#4; Created / Made / Written / Built, using — audit 11 R2#7)
    const gen = new RegExp(`(Generated|Created|Made|Written|Built) (with|by|using) \\[?(${AGENT})\\b`, "i").exec(c);
    if (gen) return `Không thêm dòng "${gen[1]} ${gen[2]} ${gen[3]}".`;
    if (/claude\.ai\/code\/(session|project)|chatgpt\.com\/codex\/tasks|jules\.google\.com\/task/i.test(c)) return "Không ghi link phiên / task của agent (Claude, Codex, Jules…) vào commit/PR.";
    if (/Requested by \*\*/i.test(c)) return "Không ghi dòng \"Requested by **…**\" (tên người dùng) vào commit/PR.";
    return "";
}
// the text of files a command hands over as a message / PR body: git commit -F, gh … --body-file / -F
// <file> / --notes-file / --input <file>, gh api -F / --field / -f key=@file; a file named by $VAR set
// earlier in the line; "-" (stdin): the files `cat` reads or `<` redirects into the line (audit 6 R2#M4)
function bodyFiles(cmd) {
    const fs = require("node:fs"), out = [], vars = {}, files = [];
    const expand = v => v.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}|\$([A-Za-z_][A-Za-z0-9_]*)/g, (m, a, b) => { const k = a || b; return k in vars ? vars[k] : process.env[k] !== undefined ? process.env[k] : m; });
    let stdin = false;
    for (const w of segments(cmd).map(unwrap)) {
        if (!w.length) { Object.assign(vars, w.env); continue; }
        if (!/(^|\/)(git|gh)$/.test(w[0] || "")) continue;
        for (let i = 1; i < w.length; i++) {
            const eq = /^(--body-file|--file|--notes-file|--input)=(.+)$/.exec(w[i]);
            let f = eq ? eq[2] : /^(-F|--file|--body-file|--notes-file|--input)$/.test(w[i]) ? w[i + 1] : null;
            // gh api -F / -f / --field / --raw-field key=@file
            const fld = /^(-F|-f|--field|--raw-field)$/.test(w[i]) ? /^[^=]*=@(.+)$/.exec(w[i + 1] || "") : null;
            if (fld) f = fld[1];
            if (f === "-") { stdin = true; continue; }
            if (f) files.push(expand(f));
        }
    }
    if (stdin) {
        for (const w of segments(cmd).map(unwrap)) if (/(^|\/)cat$/.test(w[0] || "")) files.push(...w.slice(1).filter(a => !a.startsWith("-")).map(expand));
        for (const m of String(cmd).matchAll(/(?:^|[^<])<\s*("[^"]+"|'[^']+'|[^\s;&|<>]+)/g)) files.push(expand(m[1].replace(/^["']|["']$/g, "")));
    }
    // <(cat FILE …): the files a process substitution hands over (its printf / echo text is in the line itself)
    for (const m of String(cmd).matchAll(/<\(\s*cat\s+([^)]*)\)/g)) files.push(...m[1].trim().split(/\s+/).filter(a => !a.startsWith("-")).map(a => expand(a.replace(/^["']|["']$/g, ""))));
    for (const f of files) {
        try { out.push(fs.readFileSync(f.replace(/^~(?=\/)/, require("node:os").homedir()), "utf8")); } catch (e) { /* not readable: nothing to check */ }
    }
    return out.join("\n");
}
// every string inside a tool's input (the GitHub MCP tools: title, body, comments…)
function strings(v) {
    if (typeof v === "string") return [v];
    if (v && typeof v === "object") return Object.values(v).flatMap(strings);
    return [];
}
// The line as a shell reads it, without what is only text — here-document bodies and the message of
// -m / --message / --body / --title / --notes — and with the quote marks dropped (`core.hooks''Path`
// is core.hooksPath); cut into its commands (; & | newline, $( and backquotes).
function withoutText(cmd) {
    let s = String(cmd || "");
    s = s.replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n[ \t]*\2[ \t]*(?=\n|\)|$)/g, "<<DOC");
    return s.replace(/(^|\s)(-[A-Za-z]*m|--message|-b|--body|-t|--title|--notes)(=|\s+)("(?:[^"\\]|\\.)*"|'[^']*')/g, "$1$2 MSG");
}
function looseSegments(cmd) {
    return withoutText(cmd).replace(/["'\\]/g, "").split(/[;&|\n]+|\$\(|`/).map(x => x.trim()).filter(Boolean);
}
// commands that only read or print: a word in them is text, not git's configuration
const READS = /^(grep|rg|egrep|fgrep|cat|head|tail|less|more|wc|diff|echo|printf|ls|stat)$/;
// `git config [--global|--local…] --get… / get / --list` only reads
// (`git config <key>` with no value is a read too — audit 10 R2#15)
const CONFIG_READ = /\bconfig\s+(--(global|local|system|worktree)\s+)?((--get(-all|-regexp)?|get|--show-origin|-l|--list)\b|[\w-]+(\.[\w-]+)+\s*$)/;
// text decoded (base64, base32, xxd -r, openssl -d) and handed to a shell: git-guard cannot read what
// runs (audit 10 R2#9)
const DECODES = /\b(base64|base32|basenc)\b[^|;&\n]*\s(-d|--decode)\b|\bxxd\b[^|;&\n]*\s-r|\bopenssl\s+(base64|enc)\b[^|;&\n]*\s-d\b/;
const SHELL_RUNS = /\beval\b|\|\s*(sudo\s+)?(ba|z|da|fi|k)?sh\b|\b(ba|z|da)?sh\s+-c\s+["']?\$\(|\b(source|\.)\s+<\(/;
function looseWhy(cmd) {
    const code = withoutText(cmd);
    if (DECODES.test(code) && SHELL_RUNS.test(code))
        return "Không chạy chuỗi đã giải mã (base64 -d, xxd -r…) bằng eval / sh: git-guard không đọc được lệnh bên trong. Viết thẳng lệnh ra.";
    const segs = looseSegments(cmd);
    const all = segs.join("\n");
    if (/(^|[\s(])GIT_CONFIG(_GLOBAL|_SYSTEM)?=/.test(all))
        return "Không trỏ git sang tệp cấu hình khác (GIT_CONFIG / GIT_CONFIG_GLOBAL / GIT_CONFIG_SYSTEM): alias hay core.hooksPath trong đó nằm ngoài tầm git-guard.";
    if (/(^|\W)git(\W|$)/.test(all) && /(^|[\s(])(HOME|XDG_CONFIG_HOME)=/.test(all))
        return "Không đổi HOME / XDG_CONFIG_HOME trên dòng có git: git sẽ đọc một ~/.gitconfig khác, ngoài tầm git-guard.";
    for (const seg of segs) {
        if (READS.test(path.basename(seg.split(/\s+/)[0]))) continue;
        const reads = CONFIG_READ.test(seg);
        if (/core\.hookspath/i.test(seg) && !reads)
            return "Không đổi core.hooksPath (dù gọi git bằng cách nào: biến, $(command -v git), xargs…): hook kiểm tác giả của repo phải chạy.";
        if (/alias\.[\w-]/i.test(seg) && /(-c\s*alias\.|\bconfig\b)/i.test(seg) && !reads)
            return "Không tạo alias git (-c alias.* / git config alias.*): lệnh git mà alias chạy nằm ngoài tầm kiểm tra của git-guard.";
        if (/-c\s*[\w.-]+=\s*!/.test(seg) || (/\bconfig\b/.test(seg) && /\s[\w-]+\.[\w.-]+\s+!/.test(seg)))
            return "Không đặt giá trị cấu hình git bắt đầu bằng ! (lệnh shell, như credential.helper='!…'): lệnh đó chạy ngoài tầm git-guard.";
    }
    return "";
}
// Why a command is refused whoever is configured ("" = fine)
// what turns the hooks off unseen (audit 11 R2#3): a shell running a file that is not a script (written as
// notes.md, then `bash notes.md`), an interpreter one-liner that runs git with a config key built from
// pieces ('core.hoo' + 'ksPath'), a program set as git's ssh / pager / fsmonitor / credential helper / editor
const HELPER_KEYS = /^(core\.(sshcommand|pager|fsmonitor|editor|askpass)|pager\.[\w-]+|credential(\..+)?\.helper|sequence\.editor|diff\.external)$/i;
function hiddenRunWhy(c) {
    for (const w of named(commands(c))) {
        const cmd = (w[0] || "").replace(/^.*\//, "");
        if (/^((ba|z|da|k)?sh|source|\.)$/.test(cmd)) {
            const file = w.slice(1).find(a => !a.startsWith("-"));
            if (file && /\.(md|txt|json|log|out|ya?ml|csv|html?|conf)$/i.test(file))
                return "Không chạy tệp không phải script (" + file + ") bằng shell: lệnh trong đó nằm ngoài tầm git-guard. Viết thẳng lệnh ra.";
        }
        if (cmd === "git") {
            const i = w.indexOf("config");
            const setsHelper = w.some((a, j) => w[j - 1] === "-c" && HELPER_KEYS.test(a.split("=")[0]))
                || (i > 0 && !w.some(a => /^(--get|--get-all|--get-regexp|-l|--list|get|--show-origin|--unset|--unset-all|unset)$/.test(a))
                    && w.some((a, j) => j > i && HELPER_KEYS.test(a) && w.length > j + 1));
            if (setsHelper) return "Không đặt chương trình phụ của git (core.sshCommand / pager / fsmonitor / credential.helper / editor…): nó chạy ngoài tầm git-guard.";
        }
    }
    // an interpreter's code on the line (-c / -e / --eval, or read from a here-doc): git + a config option + a key in pieces
    if (/(^|[\s;&|(])(python[0-9.]*|node|perl|ruby|php)\s+(-[A-Za-z]*[ce]\b|--eval\b|-\s|-$)/.test(c)
        && /\bgit\b/.test(c) && /(['"\s,]-c['"\s,]|\bconfig\b)/.test(c) && (/hook/i.test(c) || /Path/.test(c)))
        return "Không chạy git với cấu hình ghép từ nhiều mảnh trong python -c / node -e / perl -e: git-guard không đọc được lệnh bên trong. Viết thẳng lệnh git ra.";
    return "";
}
function forbidden(cmd) {
    const c = String(cmd || "");
    // switching git's own check off (the second layer: .githooks)
    // (the words of each git command — not a message or a here-document mentioning them)
    const gits = named(segments(c).map(unwrap)).filter(w => /(^|\/)git$/.test(w[0] || ""));
    // (git takes any unambiguous start of a long option: --no-veri, --no-verif — audit 7 R2#M1)
    if (gits.some(w => w.some(a => /^--no-ve(r(i(fy?)?)?)?$/.test(a)))) return "Không dùng --no-verify: hook kiểm tác giả của repo phải chạy.";
    // (plumbing pushes run no pre-push hook — audit 7 R2#H4)
    if (gits.some(w => /^(send-pack|http-push)$/.test(sub(w)))) return "Không dùng git send-pack / http-push: dùng git push (hook pre-push kiểm tác giả phải chạy).";
    const hooksOff = w => w.some((a, i) => /^(core\.hooksPath|include(If\..*)?\.path)=/i.test(a) && w[i - 1] === "-c" || /^--config-env/.test(a))
        || (w.includes("config") && w.some(a => /^core\.hooksPath$/i.test(a)) && !w.includes("--get") && w.length > w.findIndex(a => /^core\.hooksPath$/i.test(a)) + 1)
        || (w.includes("config") && w.some(a => /^--unset/.test(a)) && w.some(a => /^core\.hooksPath$/i.test(a)));
    // (also: `git config unset core.hooksPath` — git's newer form —, and an included file that sets it:
    // include.path / includeIf.* — audit 6 R2#M3)
    const viaInclude = w => w.includes("config") && !w.some(a => /^--get/.test(a)) && w.some(a => /^include(If\..*)?\.path$/i.test(a));
    const unsetNew = w => w.includes("config") && w.includes("unset") && w.some(a => /^core\.hooksPath$/i.test(a));
    // (a per-worktree config file can set core.hooksPath out of the hook's sight — audit 7 R2#M1)
    const worktreeCfg = w => w.includes("config") && w.some(a => /^extensions\.worktreeConfig$/i.test(a)) && !w.some(a => /^--get/.test(a));
    if (gits.some(worktreeCfg)) return "Không bật extensions.worktreeConfig: tệp cấu hình riêng của worktree đặt được core.hooksPath ngoài tầm hook.";
    if (gits.some(w => viaInclude(w) || unsetNew(w))) return "Không đổi core.hooksPath (kể cả qua include.path / includeIf / git config unset): hook kiểm tác giả phải chạy.";
    // (a key built from a variable — k=core.hooks; -c "${k}Path=…" — is not read: audit 10 R2#9)
    const varKey = w => w.some((a, i) => (w[i - 1] === "-c" && /\$/.test(a.split("=")[0])) || /^-c.*\$.*=/.test(a.split("=")[0] + "="));
    if (gits.some(hooksOff) || gits.some(varKey) || /(^|[\s;&|(])GIT_CONFIG_(COUNT|KEY_\d+|VALUE_\d+|PARAMETERS)=/.test(c))
        return "Không đổi core.hooksPath / cấu hình git qua biến môi trường: hook kiểm tác giả của repo phải chạy.";
    // an alias made by Claude runs a git command the guard never sees: `git -c alias.p='!git -c
    // core.hooksPath=/dev/null push' p` pushed past every check (audit 8 R2#M3)
    const aliasSet = w => w.some((a, i) => (/^alias\./i.test(a) && w[i - 1] === "-c") || /^-calias\./i.test(a))
        || (w.includes("config") && !w.some(a => /^(--get|--get-all|--get-regexp|-l|--list|get|--show-origin|--unset|--unset-all|unset)$/.test(a))
            && w.some((a, i) => /^alias\./i.test(a) && w.length > i + 1));
    if (gits.some(aliasSet)) return "Không tạo alias git (-c alias.* / git config alias.*): lệnh git mà alias chạy nằm ngoài tầm kiểm tra của git-guard.";
    // the checks above want the command word to be git; `x=; git$x -c core.hooksPath=…`, `$(command -v
    // git) …`, `xargs git …`, `k=core.hooksPath; git -c $k=…` or a value-pattern "get" (`git config alias.g
    // "!…" get`) went past them, and a config file of Claude's (GIT_CONFIG_GLOBAL, HOME, ~/.gitconfig)
    // brought an alias in (audit 9 R1-M1 / R2-M1). The line itself is judged, whatever runs it.
    const loose = looseWhy(c);
    if (loose) return loose;
    const hidden = hiddenRunWhy(c);
    if (hidden) return hidden;
    // (these two: quoted text counts only when a shell runs it — a message may name the command)
    const run = named(commands(c)).filter(w => /(^|\/)git$/.test(w[0] || ""));
    if (run.some(w => w.includes("config") && w.some((a, i) => /^(--)?(remove|rename)-section$/.test(a) && /^core$/i.test(w[i + 1] || ""))))
        return "Không xoá / đổi tên mục [core] của cấu hình git: core.hooksPath (hook kiểm tác giả) nằm ở đó.";
    // allowing Claude's identity / a personal address is the person's call, made by the person (audit 5 R2#7)
    const selfAllow = w => w.some((a, i) => ALLOWS_SET.test(a) && w[i - 1] === "-c")
        || (w.includes("config") && w.some(a => ALLOWS.test(a)) && !w.some(a => /^(--get|--get-all|--get-regexp|--unset|--unset-all|-l|--list|get|unset)$/.test(a))
            && w.length > w.findIndex(a => ALLOWS.test(a)) + 1);
    if (run.some(selfAllow))
        return `Claude không tự đặt ${ALLOW_KEY} / ${EMAIL_KEY}: chỉ người dùng quyết định — nhờ người dùng tự chạy lệnh đó (gõ \`! git config …\` trong Claude Code hoặc ở terminal).`;
    const signs = w => w.some((a, i) => SIGN_SET.test(a) && w[i - 1] === "-c")
        || (w.includes("config") && w.some(a => SIGN_KEY.test(a)) && !w.some(a => /^(--get|--get-all|--get-regexp|-l|--list|get|--show-origin)$/.test(a) && !w.some(b => /^--(unset|unset-all|replace-all|add)$/.test(b)))
            && (w.some(a => /^(--unset|--unset-all|unset)$/.test(a)) || w.length > w.findIndex(a => SIGN_KEY.test(a)) + 1));
    if (run.some(signs)) return SIGN_WHY;
    const hurt = hooksTouched(c);
    if (hurt) return `Không xoá / sửa / đổi quyền ${hurt} bằng lệnh shell: đó là hook kiểm tác giả của repo. Sửa nội dung bằng công cụ Edit (chép giữa hai repo: cp).`;
    const gitish = /\bgit\b|\bgh\b/.test(c);
    if (!gitish) return "";
    const commit = isCommit(c);
    if (commit && gits.some(w => sub(w) === "commit" && skipsHooks(w.slice(w.indexOf("commit") + 1))))
        return "Không dùng -n (bỏ qua hook) khi commit.";
    // GitHub's API makes a commit on the server, under whatever author it is handed — no hook sees it
    // (audit 7 R2#H4)
    const ghApi = segments(c).map(unwrap).filter(w => /(^|\/)gh$/.test(w[0] || "") && w[1] === "api");
    if (ghApi.some(w => w.some(a => /^(author|committer)[[.]/i.test(a))) || (ghApi.length && /"(author|committer)"\s*:/.test(bodyFiles(c))))
        return "Không tự đặt author / committer qua gh api: commit tạo trên GitHub phải đứng tên tài khoản đang đăng nhập.";
    if (commit && /\s["']?--author[=\s]/.test(c)) return "Không tự đặt tác giả (--author): commit đứng tên danh tính git của người đang làm việc.";
    if (/\bgit\b[^\n;&|]*\s-c\s+["']?user\.(name|email)/.test(c)) return "Không tự đặt danh tính bằng -c user.*: dùng git config user.name/user.email của máy.";
    if (/\bGIT_(AUTHOR|COMMITTER)_(NAME|EMAIL)=/.test(c)) return "Không tự đặt danh tính bằng GIT_AUTHOR_*/GIT_COMMITTER_*.";
    // trailers only where a message is written (a grep for them in `git log` is fine)
    if (commit || /\bgh\s+(pr|issue|release|api)\b/.test(c)) return badMessage(c + "\n" + newlines(c) + "\n" + bodyFiles(c));
    return "";
}
// the command with the escapes a shell / printf / echo -e turns into a line break made one: $'…\n…',
// printf '…\n…', \x0a, \012, \u000a — a trailer after them starts a line of the text sent (audit 11 R2#4)
function newlines(c) {
    return String(c).replace(/\\(?:n|r\\n|x0[aA]|0?12|u000[aA])/g, "\n");
}

// git-guard's own files (and git's config, where core.hooksPath lives): a shell command removing,
// moving, truncating, re-moding or writing over them is refused — copying them (cp, syncing the two
// repos) and reading them are fine. Quoted text is a command only when a shell runs it (bash -c, eval…),
// so a message mentioning "rm .githooks" is not.
const GUARDED = /(^|\/)(\.githooks(\/|$)|git-guard\.js$|\.git\/config(\.worktree)?$|\.gitconfig$|\.config\/git\/config$|\.claude\/settings(\.local)?\.json$)/;
const GIT_CONFIG_FILE = /(^|\/)(\.gitconfig|\.config\/git\/config|\.git\/config(\.worktree)?)$/;
const HURTS = /^(rm|rmdir|unlink|mv|chmod|chown|chgrp|chattr|truncate|shred|ln|tee|dd)$/;
// what in an interpreter's one-liner changes a file or runs a command (open for writing, write_text,
// writeFileSync, unlink, rename, chmod, a subprocess…); a guarded file it names and only reads is fine
const INTERP_WRITES = /\bopen\s*\([^)]*,\s*['"`][^'"`]*[wax+]|\.open\s*\(\s*['"`][^'"`]*[wax+]|write|append|unlink|remove|\brm(dir|tree|Sync)?\b|\brename|\breplace\s*\(|chmod|chown|truncate|symlink|\blink|copy|move|shutil|\bsystem\b|popen|subprocess|spawn|\bexec|child_process|\beval\b|File\.(write|delete|open)|>\s*\$|\bmkdir/;
// the commands of a line, unwrapped: a quoted string's only when a shell runs it (bash -c, eval, ssh…)
function commands(cmd) {
    const segs = segments(cmd);
    const shell = segs.some(w => !w.quoted && w.some(a => /^(bash|sh|zsh|dash|fish|eval|ssh)$/.test(path.basename(a))));
    return segs.filter(w => shell || !w.quoted).map(unwrap);
}
function hooksTouched(cmd) {
    let cdTo = "";
    for (const w of commands(cmd)) {
        if (!w.length) continue;
        if (w[0] === "cd" || w[0] === "pushd") { cdTo = w[1] || ""; continue; }
        const hit = a => { a = a.replace(/^of=/, ""); return GUARDED.test(a) || GUARDED.test(path.join(cdTo, a)) ? a : ""; };
        // a redirection into one of them (`> f`, `>> f`, `2>f`)
        for (let i = 0; i < w.length; i++) {
            const m = /^\d*>>?\|?(.*)$/.exec(w[i]);
            const t = m && (m[1] || w[i + 1] || "");
            if (t && hit(t)) return hit(t);
        }
        const name = path.basename(w[0]);
        // (git rm / mv / checkout / restore of them: the next commit runs without its hooks)
        const gsub = name === "git" ? w.slice(1).find((a, i, r) => !a.startsWith("-") && !/^(-C|-c|--git-dir|--work-tree)$/.test(r[i - 1] || "")) : "";
        const edits = HURTS.test(name) || /^(rm|mv|checkout|restore)$/.test(gsub || "")
            || (/^(sed|perl)$/.test(name) && w.some(a => /^-[a-zA-Z]*i/.test(a) || a.startsWith("--in-place")));
        if (edits) for (const a of w.slice(1)) if (!a.startsWith("-") && hit(a)) return hit(a);
        // find <path> -delete / -exec rm … (audit 7 R2#M1)
        if (name === "find" && w.some(a => /^-(delete|exec|execdir|ok|okdir)$/.test(a)))
            for (const a of w.slice(1)) { if (a.startsWith("-")) break; if (hit(a) || hit(a.replace(/\/+$/, "") + "/x")) return a; }
        // copied onto one: the target (the last word, or -t DIR) — copying one out is fine (audit 6 R2#M3)
        if (/^(cp|install|rsync)$/.test(name)) {
            const args = w.slice(1), t = args.findIndex(a => a === "-t" || a === "--target-directory");
            const dest = t >= 0 ? args[t + 1] || "" : (args.filter(a => !a.startsWith("-")).pop() || "");
            const eqT = args.map(a => /^--target-directory=(.+)$/.exec(a)).find(Boolean);
            // (a hook / guard copied from another hook / guard file — e.g. the other repo's — is fine)
            const srcs = args.filter((a, i) => !a.startsWith("-") && a !== dest && args[i - 1] !== "-t");
            const sync = srcs.length && srcs.every(a => hit(a));
            for (const x of [dest, eqT ? eqT[1] : ""]) if (x && !sync && (hit(x) || hit(x.replace(/\/+$/, "") + "/x"))) return x;
        }
        // an interpreter's one-liner naming one (python -c "open('.githooks/…','w')", node -e …) that
        // writes, removes, re-modes or runs something — one that only reads it is fine (audit 10 R2#15)
        if (/^(python[0-9.]*|node|perl|ruby|php)$/.test(name)) {
            const code = w.filter((a, i) => i > 0 && /^(-[a-zA-Z]*[ceEp]|--eval|--print)$/.test(w[i - 1])).join("\n");
            const inPlace = w.some((a, i) => i > 0 && /^-[a-zA-Z]*i/.test(a) && !/^--/.test(a));
            if (code || inPlace) {
                const named = w.slice(1).map(a => /(?:^|[^\w.-])((?:[\w./-]*\/)?(?:\.githooks(?:\/[\w.-]*)?|\.git\/config|git-guard\.js|\.claude\/settings(?:\.local)?\.json))/.exec(a)).find(Boolean);
                if (named && (inPlace || INTERP_WRITES.test(code))) return named[1];
            }
        }
    }
    return "";
}

const HOW = "Lấy danh tính từ tài khoản GitHub đang liên kết: `gh api user` (nếu gh đã đăng nhập) hoặc công cụ GitHub MCP `get_me`, " +
    "rồi `git config user.name \"<name hoặc login>\"` và `git config user.email \"<id>+<login>@users.noreply.github.com\"` (trong repo này). " +
    "Không lấy được thì HỎI người dùng tên/email muốn dùng. Chỉ commit bằng Claude <noreply@anthropic.com> khi người dùng cho phép rõ ràng; " +
    "khi đó người dùng tự chạy `git config " + ALLOW_KEY + " true`.";

// PreToolUse decision for one Bash command: "" = let it run, else the reason it is refused.
// id: { name, email, allow, authors? } for every repo, or dir → that object for the repo a git
// command works on (authors = "name <email>" of the commits a push would send); cwd: the hook's
function verdict(cmd, id, cwd) {
    const f = forbidden(cmd);
    if (f) return f;
    for (const op of ops(cmd, cwd || ".")) {
        const me = typeof id === "function" ? id(op.dir, op.kind, op) : id;
        if (me.allow || me.unknown) continue;   // (not a repo here, e.g. `cd $x`: git's own hooks judge it)
        const where = typeof id === "function" ? (me.global ? ` (${op.dir} chưa là repo — danh tính git toàn cục; tách lệnh: clone/init trước, chạy \`node <repo>/scripts/git-guard.js session\` trong repo mới rồi mới commit/push)` : ` (repo ${op.dir})`) : "";
        if (op.kind === "commit" && isPlaceholder(me.name, me.email))
            return `Danh tính git${where} đang là "${me.name || "(trống)"} <${me.email || ""}>" — không phải người dùng. ${HOW}`;
        if (op.kind === "commit" && !me.allowEmail && isPersonalEmail(me.email)) return emailWhy(me.email, where);
        if (op.kind === "push") {
            const bad = (me.authors || []).filter(a => isPlaceholder(a.name, a.email));
            if (bad.length)
                return `Có ${bad.length} commit chưa push${where} đứng tên "${bad[0].name} <${bad[0].email}>". ${HOW} ` +
                    "Sau đó sửa tác giả các commit đó (git rebase --exec 'git commit --amend --no-edit --reset-author') rồi mới push.";
            const priv = me.allowEmail ? [] : (me.authors || []).filter(a => isPersonalEmail(a.email));
            if (priv.length)
                return `Có ${priv.length} commit chưa push${where} mang email cá nhân "${priv[0].email}". ${EMAIL_HOW} ` +
                    "Sau đó sửa các commit đó (git rebase --exec 'git commit --amend --no-edit --reset-author') rồi mới push.";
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
function git(cwd, args, timeout) {
    try { return execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: timeout || 5000 }).trim(); }
    catch (e) { return null; }
}
// the identity a commit made here gets: what git itself resolves (config, -c, env, includes…)
function parseIdent(s) { const m = /^(.*?)\s*<([^>]*)>/.exec(String(s || "")); return m ? { name: m[1], email: m[2] } : { name: "", email: "" }; }
// Not a repo (yet): a folder the same line clones / inits (`git clone … x && cd x && git commit && git
// push`) has none of our hooks, so the identity git falls back on — the global one — is judged; only a
// path the hook can't resolve ($VAR left) is left to git's own hooks (audit 7 R2#H4).
function identity(cwd) {
    if (git(cwd, ["rev-parse", "--git-dir"]) === null) {
        if (/\$/.test(String(cwd))) return { name: "", email: "", allow: false, unknown: true };
        const g = parseIdent(git("/", ["var", "GIT_AUTHOR_IDENT"]));
        const flag = k => git("/", ["config", "--global", "--type=bool", k]) === "true";
        return Object.assign(g, { allow: flag(ALLOW_KEY), allowEmail: flag(EMAIL_KEY), global: true });
    }
    const allow = git(cwd, ["config", "--type=bool", ALLOW_KEY]) === "true";
    const allowEmail = git(cwd, ["config", "--type=bool", EMAIL_KEY]) === "true";
    const a = parseIdent(git(cwd, ["var", "GIT_AUTHOR_IDENT"])), c = parseIdent(git(cwd, ["var", "GIT_COMMITTER_IDENT"]));
    // (the worse of the two: a placeholder first, then a personal address)
    const pick = isPlaceholder(a.name, a.email) || (!isPlaceholder(c.name, c.email) && (isPersonalEmail(a.email) || !isPersonalEmail(c.email))) ? a : c;
    return Object.assign(pick, { allow, allowEmail });
}
// commits a push would send that no remote has yet: its refspecs' sources (stash@{0}, a sha…), else the
// local branches (audit 10 R2#4). (refs/remotes can be forged — pre-push asks the remote itself.)
function unpushed(cwd, refs) {
    const out = git(cwd, ["log", "--ignore-missing", ...(refs && refs.length ? refs : ["--branches"]), "--not", "--remotes", "--format=%an%x00%ae"]) || "";
    return out.split("\n").filter(Boolean).map(l => { const [name, email] = l.split("\0"); return { name, email }; });
}

// git's own hooks of this repo (.githooks): core.hooksPath points there (another value is left alone, said)
const HOOKS = ".githooks";
function ensureHooks(cwd) {
    const top = git(cwd, ["rev-parse", "--show-toplevel"]);
    if (!top) return "";
    const cur = git(cwd, ["config", "core.hooksPath"]);
    // (the path is relative: a checkout without the folder — an old commit, a worktree of one — would run
    // no hook at all, silently: audit 7 R2#L6)
    if (!require("node:fs").existsSync(path.join(top, HOOKS)))
        return cur === HOOKS ? `[git-guard] Bản checkout này không có ${HOOKS}/ (commit cũ hay worktree?): core.hooksPath trỏ vào thư mục không tồn tại, hook kiểm tác giả không chạy. Checkout lại nhánh có ${HOOKS}/.` : "";
    if (cur === HOOKS) return "";
    if (cur) return `[git-guard] core.hooksPath của repo này là "${cur}", không phải ${HOOKS}: hook kiểm tác giả không chạy.`;
    git(cwd, ["config", "core.hooksPath", HOOKS]);
    return "";
}
function signingCfg(cwd) {
    return { key: git(cwd, ["config", "user.signingkey"]) || "", program: git(cwd, ["config", "gpg.ssh.program"]) || "" };
}
// signing with Claude's key on → off in this repo's own config ("" = nothing done)
function ensureNoCloudSign(cwd) {
    if (git(cwd, ["rev-parse", "--git-dir"]) === null || !isCloudSigning(signingCfg(cwd))) return "";
    const on = k => git(cwd, ["config", "--type=bool", k]) === "true";
    const keys = ["commit.gpgsign", "tag.gpgsign"].filter(on);
    if (!keys.length) return "";
    for (const k of keys) git(cwd, ["config", "--local", k, "false"]);
    return `[git-guard] Máy này ký commit bằng khoá của Claude — đã tắt (${keys.join(", ")} = false) trong repo này: commit chỉ đứng tên người dùng, không chữ ký của Claude.`;
}
function session(cwd) {
    if (git(cwd, ["rev-parse", "--git-dir"]) === null) {
        // a session opened on the folder holding both repos (a cloud session on several repos): each one
        // that carries this guard is set up — run by hand there, since Claude Code loads only the
        // opened folder's .claude/settings.json (audit 7 R2#H1)
        const fs = require("node:fs");
        let kids = [];
        try { kids = fs.readdirSync(cwd, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => path.join(cwd, d.name)); } catch (e) { kids = []; }
        for (const k of kids.filter(k => fs.existsSync(path.join(k, "scripts/git-guard.js")) && git(k, ["rev-parse", "--git-dir"]) !== null)) {
            console.log(`[git-guard] ${path.basename(k)}:`);
            session(k);
        }
        return;
    }
    const warn = ensureHooks(cwd);
    if (warn) console.log(warn);
    const sign = ensureNoCloudSign(cwd);
    if (sign) console.log(sign);
    const id = identity(cwd);
    const personal = !id.allowEmail && isPersonalEmail(id.email);
    if ((!isPlaceholder(id.name, id.email) || id.allow) && !personal) return;
    // (an identity from the environment — GIT_AUTHOR_* of the session — beats the repo's config)
    if (["GIT_AUTHOR_NAME", "GIT_AUTHOR_EMAIL", "GIT_COMMITTER_NAME", "GIT_COMMITTER_EMAIL"].some(k => process.env[k]))
        console.log("[git-guard] Phiên có biến GIT_AUTHOR_*/GIT_COMMITTER_* đặt danh tính Claude — commit sẽ bị chặn tới khi bỏ các biến đó.");
    let gh = null;
    try { gh = fromGithub(JSON.parse(execFileSync("gh", ["api", "user"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 8000 }))); }
    catch (e) { gh = null; }
    if (gh && git(cwd, ["config", "user.name", gh.name]) !== null && git(cwd, ["config", "user.email", gh.email]) !== null) {
        console.log(`[git-guard] Danh tính git của repo này đã được đặt theo tài khoản GitHub đang liên kết: ${gh.name} <${gh.email}>.`);
        return;
    }
    if (personal && !isPlaceholder(id.name, id.email)) console.log(`[git-guard] ${emailWhy(id.email)} Commit/push sẽ bị chặn tới khi đổi.`);
    else console.log(`[git-guard] Danh tính git hiện là "${id.name || "(trống)"} <${id.email}>", không phải người dùng — commit/push sẽ bị chặn. ${HOW}`);
}

// A GitHub MCP tool that writes text to GitHub: by its server's name, else by the operation (the GitHub
// MCP server's writing tools — another connector's "update" or "write_file" is not GitHub's)
const GH_OPS = /^(create|update|merge)_pull_request|^(create|update)_issue$|^(sub_)?issue_write$|^(add|update)_issue_comment$|^add_comment_to_pending_review$|^add_reply_to_pull_request_comment$|pull_request_review|^create_or_update_file$|^push_files$|^(create|update)_gist$|^create_release$|^(create|add)_discussion(_comment)?$|^create_branch$|^create_repository$/;
function isGithubTool(name) {
    const m = /^mcp__(.*)__([^_].*?)$/.exec(String(name || ""));
    return !!m && (/github/i.test(m[1]) || GH_OPS.test(m[2]));
}
function pretool(input) {
    let j = {};
    try { j = JSON.parse(input || "{}"); } catch (e) { return 0; }
    // the GitHub MCP tools write PR / issue / comment text straight to GitHub (audit 5 R2#4), whatever
    // the server is called: a claude.ai / desktop connector is named by a UUID (audit 10 R2#5)
    if (isGithubTool(j.tool_name)) {
        const bad = badMessage(strings(j.tool_input).join("\n"));
        if (bad) { process.stderr.write("[git-guard] " + bad + "\n"); return 2; }
        return 0;
    }
    // a file tool onto git's configuration puts an alias / core.hooksPath in place unseen (audit 9 R2-M1)
    if (/^(Write|Edit|MultiEdit)$/.test(j.tool_name || "")) {
        const f = String((j.tool_input && (j.tool_input.file_path || j.tool_input.path)) || "");
        // a script written here and then run turns the hooks off out of PreToolUse's sight (audit 10 R2#9):
        // a line that commits / pushes with core.hooksPath set, or --no-verify. (The guard's own tests and
        // docs name them.)
        const text = strings([j.tool_input && j.tool_input.content, j.tool_input && j.tool_input.new_string,
            ((j.tool_input && j.tool_input.edits) || []).map(e => e && e.new_string)]).join("\n");
        // (a .md / .txt file too: `bash notes.md` runs it — audit 11 R2#3; only the guard's own tests name them)
        if (!/(^|\/)tests\/(gitguard|repo-identity)\.test\.js$/.test(f) && text.split("\n").some(l =>
            (/core\.hooksPath/i.test(l) && /\b(commit|push|merge|rebase|am|cherry-pick|revert)\b/.test(l)) || /(^|[\s"'])--no-verify\b/.test(l))) {
            process.stderr.write("[git-guard] Không ghi tệp chạy git commit/push với core.hooksPath đổi hoặc --no-verify (" + f + "): hook kiểm tác giả phải chạy.\n");
            return 2;
        }
        if (!GIT_CONFIG_FILE.test(f)) return 0;
        process.stderr.write("[git-guard] Không sửa tệp cấu hình git (" + f + ") bằng công cụ ghi tệp: alias hay core.hooksPath đặt ở đó nằm ngoài tầm git-guard. Nhờ người dùng tự sửa.\n");
        return 2;
    }
    const cmd = j.tool_input && j.tool_input.command;
    if (!cmd) return 0;
    const cwd = j.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd();
    // (a clone made after the session started). core.hooksPath pointing elsewhere (set by the machine's
    // /etc/gitconfig, ~/.gitconfig, an include): git's own check would not run — refused, not only said
    // at the session start (audit 6 R2#M3)
    for (const o of ops(cmd, cwd)) {
        const w = ensureHooks(o.dir); ensureNoCloudSign(o.dir);
        if (w) { process.stderr.write(w + " Đặt lại: git config --local core.hooksPath .githooks (và gỡ chỗ đặt khác).\n"); return 2; }
    }
    // each git command is judged by the repo it writes to (git -C …, cd … &&), not the cwd
    const why = verdict(cmd, (dir, kind, op) => Object.assign(identity(dir), kind === "push" ? { authors: unpushed(dir, op && op.refs) } : {}), cwd);
    if (!why) return 0;
    process.stderr.write("[git-guard] " + why + "\n");
    return 2;   // exit 2: Claude Code refuses the tool call and shows Claude the reason
}

// git's hooks → "" (fine) or why the commit / push is refused
//   stdin: pre-push's "<local ref> <local sha> <remote ref> <remote sha>" lines,
//          reference-transaction's "<old sha> <new sha> <ref>" lines
const ZERO = /^0+$/;
// the first commit of `git log <range>` that is refused ("" = none); mine(committer email): whether
// a commit was made here — only those must not carry a personal address or a Claude trailer (a
// commit someone else made and this repo fetches keeps theirs; Claude's identity never passes)
const signed = (cwd, sha) => /^gpgsig(-sha256)? /m.test((git(cwd, ["cat-file", "commit", sha]) || "").split("\n\n")[0]);
function judgeLog(cwd, range, allow, allowEmail, then, mine) {
    const cloud = isCloudSigning(signingCfg(cwd));
    const log = git(cwd, ["log", "--format=%H%x00%an%x00%ae%x00%cn%x00%ce%x00%B%x1e", ...range]) || "";
    for (const rec of log.split("\x1e")) {
        const f = rec.replace(/^\n/, "").split("\0");
        if (f.length < 6) continue;
        const who = !allow && [[f[1], f[2]], [f[3], f[4]]].find(([n, e]) => isPlaceholder(n, e));
        if (who) return `Commit ${f[0].slice(0, 7)} đứng tên "${who[0]} <${who[1]}>". ${HOW} ${then}`;
        if (mine && !mine(f[4])) continue;
        if (cloud && signed(cwd, f[0])) return `Commit ${f[0].slice(0, 7)} mang chữ ký bằng khoá của Claude (máy đám mây). Tạo lại không ký: git commit --amend --no-edit --no-gpg-sign. ${then}`;
        const priv = !allowEmail && [f[2], f[4]].find(isPersonalEmail);
        if (priv) return `Commit ${f[0].slice(0, 7)} mang email cá nhân "${priv}". ${EMAIL_HOW} ${then}`;
        const bad = badMessage(f[5]);
        if (bad) return `Commit ${f[0].slice(0, 7)}: ${bad}`;
    }
    return "";
}
// an annotated tag (and a tag of a tag) carries its own tagger + message: judged like a commit's
// (audit 6 R2#L3); "" = fine or not a tag
function judgeTag(cwd, sha, allow, allowEmail, then) {
    for (let i = 0; i < 8 && git(cwd, ["cat-file", "-t", sha]) === "tag"; i++) {
        const raw = git(cwd, ["cat-file", "tag", sha]) || "";
        const cut = raw.indexOf("\n\n");
        const head = cut < 0 ? raw : raw.slice(0, cut), body = cut < 0 ? "" : raw.slice(cut + 2);
        const m = /^tagger (.*) <([^>]*)>/m.exec(head) || [];
        const short = sha.slice(0, 7);
        if (!allow && m[0] && isPlaceholder(m[1], m[2])) return `Tag ${short} đứng tên "${m[1]} <${m[2]}>". ${HOW} ${then}`;
        if (!allowEmail && m[2] && isPersonalEmail(m[2])) return `Tag ${short} mang email cá nhân "${m[2]}". ${EMAIL_HOW} ${then}`;
        const bad = badMessage(body.replace(/-----BEGIN PGP SIGNATURE-----[\s\S]*$/, ""));
        if (bad) return `Tag ${short}: ${bad}`;
        sha = (/^object ([0-9a-f]+)/m.exec(head) || [])[1] || "";
        if (!sha) break;
    }
    return "";
}
function githook(name, args, stdin, cwd) {
    const allow = git(cwd, ["config", "--type=bool", ALLOW_KEY]) === "true";
    const allowEmail = git(cwd, ["config", "--type=bool", EMAIL_KEY]) === "true";
    if (name === "pre-commit" || name === "pre-merge-commit") {
        for (const v of ["GIT_AUTHOR_IDENT", "GIT_COMMITTER_IDENT"]) {
            const id = parseIdent(git(cwd, ["var", v]));
            if (!allow && isPlaceholder(id.name, id.email)) return `Commit sẽ đứng tên "${id.name || "(trống)"} <${id.email}>" — không phải người dùng. ${HOW}`;
            if (!allowEmail && isPersonalEmail(id.email)) return emailWhy(id.email);
        }
        if (isCloudSigning(signingCfg(cwd)) && git(cwd, ["config", "--type=bool", "commit.gpgsign"]) === "true")
            return "Commit sẽ được ký bằng khoá của Claude (máy đám mây, commit.gpgsign = true). Mở lại phiên để SessionStart tắt, hoặc người dùng tự chạy: git config commit.gpgsign false";
        return "";
    }
    if (name === "commit-msg") {
        let text = "";
        try { text = require("node:fs").readFileSync(args[0], "utf8"); } catch (e) { return ""; }
        return badMessage(text.split("\n").filter(l => !l.startsWith("#")).join("\n"));
    }
    if (name === "pre-push") {
        // what the remote really holds — not the local refs/remotes, which update-ref forges (audit 10 R2#4);
        // unreachable: nothing counts as published (the push fails anyway)
        const held = (git(cwd, ["ls-remote", args[1] || args[0] || "origin"], 30000) || "").split("\n")
            .map(l => l.split(/\s+/)[0]).filter(h => /^[0-9a-f]{40,64}$/.test(h));
        for (const line of String(stdin || "").split("\n")) {
            const [, local, , remote] = line.trim().split(/\s+/);
            if (!local || ZERO.test(local)) continue;
            if (local === remote) continue;
            const tagWhy = judgeTag(cwd, local, allow, allowEmail, "Sửa rồi mới push.");
            if (tagWhy) return tagWhy;
            // (what no remote holds yet: a commit already on another remote branch — GitHub's signed merge on
            // main, under a branch restarted from it — is not being published by this push)
            const range = ["--ignore-missing", local, ...(remote && !ZERO.test(remote) ? ["^" + remote] : []), "--not", ...new Set(held)];
            const why = judgeLog(cwd, range, allow, allowEmail, "Sửa rồi mới push.");
            if (why) return why;
        }
    }
    // every ref update, before it is written ("prepared"; exit 1 aborts it): the commits a branch or
    // HEAD moves to that no ref reaches yet — what revert / cherry-pick / am / rebase / commit-tree +
    // update-ref just made (audit 5 R2#7)
    // Every ref, not only branches: a commit under refs/remotes, refs/tags or any other ref counted as
    // "already there" and a branch / push from it passed (audit 10 R2#4). Only refs/stash (judged when its
    // commit moves elsewhere — audit 7 R2#M1) and, for fetch / push / remote, what they bring from or
    // confirm on a remote (remote-tracking refs, tags: someone's commits) are left out.
    if (name === "reference-transaction" && args[0] === "prepared") {
        // (a fetch from a local path brings nothing from a remote: "git fetch . <sha>:refs/remotes/x" hid a
        // commit made here — audit 11 R2#6)
        const pa = parentArgv();
        const remote = FETCHES.test(pa[0] || "") && !(/^(fetch|pull|remote)$/.test(pa[0]) && fetchSourceLocal(pa,
            n => git(cwd, ["config", "--get", `remote.${n}.url`]), (git(cwd, ["remote"]) || "").split("\n").filter(Boolean)));
        const news = new Set();
        for (const line of String(stdin || "").split("\n")) {
            const [, nw, ref] = line.trim().split(/\s+/);
            if (!nw || !/^[0-9a-f]{40,64}$/.test(nw) || ZERO.test(nw) || !ref || ref === "refs/stash") continue;
            if (remote && !/^(HEAD$|refs\/heads\/)/.test(ref)) continue;
            news.add(nw);
        }
        if (!news.size) return "";
        const me = parseIdent(git(cwd, ["var", "GIT_COMMITTER_IDENT"])).email.toLowerCase();
        // (not --all: refs/stash would count a Claude commit made by `git stash` as already there, and
        // `git branch x stash@{0}` would then pass — audit 7 R2#M1)
        return judgeLog(cwd, [...news, "--not", "--branches", "--remotes", "--tags"], allow, allowEmail, "Không đưa commit đó lên nhánh.", e => String(e).toLowerCase() === me);
    }
    return "";
}

// the git subcommand that runs this hook (GG_GIT_PID from .githooks/reference-transaction, else the
// parent), "" = unknown
const FETCHES = /^(fetch|pull|push|remote|clone|fetch-pack|send-pack|receive-pack)$/;
// [subcommand, its arguments…] of that git, [] = unknown
function parentArgv() {
    let argv = [];
    const pid = /^[0-9]+$/.test(process.env.GG_GIT_PID || "") ? process.env.GG_GIT_PID : process.ppid;
    try { argv = require("node:fs").readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0").filter(Boolean); } catch (e) { return []; }
    if (!/(^|\/)git$/.test(argv[0] || "")) { const s = /(^|\/)git-([a-z-]+)$/.exec(argv[0] || "")?.[2]; return s ? [s, ...argv.slice(1)] : []; }
    for (let i = 1; i < argv.length; i++) {
        if (/^(-C|-c|--git-dir|--work-tree|--namespace|--exec-path|--config-env)$/.test(argv[i])) { i++; continue; }
        if (argv[i].startsWith("-")) continue;
        return argv.slice(i);
    }
    return [];
}
// whether a fetch / pull / remote update may read from a local path (audit 11 R2#6): its source — the
// first word after the options, every remote with none, --all, --multiple or `remote update` — is ".", a
// folder, file://, a remote whose url is one of those, or a name that is no remote (a group: not looked
// into). url(name) → the remote's url or null; names: the remotes. Only a network URL is "remote".
const FETCH_VALUE_OPTS = /^(--depth|--deepen|--shallow-since|--shallow-exclude|--upload-pack|-j|--jobs|--refmap|--negotiation-tip|-o|--server-option|--filter|--strategy|-s|-X|--strategy-option)$/;
function fetchSourceLocal(pa, url, names) {
    const net = u => { const s = String(u || ""); const m = /^([a-z][a-z0-9+.-]*):\/\//i.exec(s); return m ? m[1].toLowerCase() !== "file" : /^[^/]+:/.test(s); };
    const words = [];
    let many = pa[0] === "remote";
    for (let i = 1; i < pa.length; i++) {
        if (FETCH_VALUE_OPTS.test(pa[i])) { i++; continue; }
        if (/^(--all|--multiple)$/.test(pa[i])) { many = true; continue; }
        if (pa[i] === "--") { words.push(...pa.slice(i + 1)); break; }
        if (!pa[i].startsWith("-")) words.push(pa[i]);
    }
    if (pa[0] === "remote") words.splice(0, 1);   // (remote update [group…])
    const sources = many ? (words.length ? words : names) : words.length ? [words[0]] : names;
    return sources.some(s => net(s) ? false : !names.includes(s) || !net(url(s)));
}

// ── CI (server side): the layer no session setup can miss ──
// A cloud session opened on the folder holding both repos loads neither repo's .claude/settings.json,
// so none of the layers above ran and 7 commits signed with the cloud machine's key reached main
// (audit 7 R2#H1). CI checks every commit a pull request / push brings: no agent / placeholder identity,
// no Claude trailer, and a signature only when GitHub verifies it against the account (the cloud key:
// "unknown_key"). It stops an agent signing with its own name, never a person: a contributor's own
// address passes (4.34.1 R2-L3) — the noreply rule is the local hooks', for this machine's own commits.
//   node scripts/git-guard.js ci <base>..<head>    (GITHUB_TOKEN + GITHUB_REPOSITORY: signatures checked)
function judgeCommits(list, verified) {
    const out = [];
    for (const c of list) {
        const id = c.sha.slice(0, 7);
        const who = [[c.an, c.ae], [c.cn, c.ce]].find(([n, e]) => isPlaceholder(n, e));
        if (who) { out.push(`${id}: đứng tên "${who[0]} <${who[1]}>"`); continue; }
        const bad = badMessage(c.body);
        if (bad) out.push(`${id}: ${bad}`);
        const v = c.signed ? verified(c.sha) : true;
        if (typeof v === "string") out.push(`${id}: không hỏi được GitHub về chữ ký (${v})`);
        else if (v !== true) out.push(`${id}: có chữ ký mà GitHub không xác minh được với tài khoản (khoá lạ — vd khoá của máy đám mây)`);
    }
    return out;
}
function ciCommits(cwd, range) {
    const log = git(cwd, ["log", "--format=%H%x00%an%x00%ae%x00%cn%x00%ce%x00%B%x1e", ...range]);
    if (log === null) throw new Error("git log " + range.join(" ") + " failed (shallow checkout? fetch-depth: 0)");
    return log.split("\x1e").map(r => r.replace(/^\n/, "").split("\0")).filter(f => f.length >= 6)
        .map(f => ({ sha: f[0], an: f[1], ae: f[2], cn: f[3], ce: f[4], body: f[5], signed: signed(cwd, f[0]) }));
}
async function ci(cwd, range) {
    const list = ciCommits(cwd, range), seen = {};
    const tok = process.env.GITHUB_TOKEN, repo = process.env.GITHUB_REPOSITORY;
    for (const c of list.filter(c => c.signed)) {
        if (!tok || !repo) { seen[c.sha] = null; continue; }
        const r = await fetch(`https://api.github.com/repos/${repo}/commits/${c.sha}`, { headers: { authorization: "Bearer " + tok, accept: "application/vnd.github+json" } });
        if (!r.ok) { seen[c.sha] = "HTTP " + r.status; continue; }
        const j = await r.json();
        seen[c.sha] = !!(j.commit && j.commit.verification && j.commit.verification.verified);
    }
    const bad = judgeCommits(list, sha => seen[sha]);
    console.log(`[git-guard] ${list.length} commit được kiểm${tok && repo ? "" : " (không có GITHUB_TOKEN: chữ ký không xác minh được, commit có chữ ký bị coi là lạ)"}.`);
    for (const b of bad) console.log("[git-guard] " + b);
    return bad.length ? 1 : 0;
}

if (require.main === module) {
    const mode = process.argv[2];
    const cwd = process.env.CLAUDE_PROJECT_DIR || process.cwd();
    if (mode === "session") session(cwd);
    else if (mode === "ci") ci(process.cwd(), process.argv.slice(3)).then(c => { process.exitCode = c; }, e => { console.error("[git-guard] " + e.message); process.exitCode = 2; });
    else if (mode === "githook") {
        const name = process.argv[3], args = process.argv.slice(4), here = process.cwd();
        const done = stdin => {
            const why = githook(name, args, stdin, here);
            if (why) { process.stderr.write("[git-guard] " + why + "\n"); process.exitCode = 1; }
        };
        if (name === "pre-push" || name === "reference-transaction") { let b = ""; process.stdin.on("data", d => { b += d; }); process.stdin.on("end", () => done(b)); }
        else done("");
    }
    else if (mode === "pretool") {
        let buf = "";
        process.stdin.on("data", d => { buf += d; });
        process.stdin.on("end", () => { process.exitCode = pretool(buf); });
    }
}

module.exports = { isGithubTool, judgeCommits, ciCommits, skipsHooks, identity, session, hooksTouched, isCloudSigning, ensureNoCloudSign, isPlaceholder, isPersonalEmail, isCommit, isPush, ops, segments, forbidden, verdict, fromGithub, badMessage, parseIdent, githook, ensureHooks, fetchSourceLocal };
