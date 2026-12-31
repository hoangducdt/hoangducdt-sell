#!/usr/bin/env node
"use strict";
const { execFileSync } = require("node:child_process");

const ALLOW_KEY = "gitguard.allowClaudeAuthor";
const ALLOWS = /^gitguard\.(allowClaudeAuthor|allowEmail)$/i, ALLOWS_SET = /^gitguard\.(allowClaudeAuthor|allowEmail)=/i;

const AGENT = "claude|codex|chatgpt|openai|antigravity|gemini|jules|copilot|cursor|devin|aider";
const AGENT_NAME = new RegExp(`^(claude( code)?|(openai )?codex( cli)?|chatgpt|antigravity|gemini( cli| code assist)?|(github )?copilot|cursor( agent)?|devin|aider)$`, "i");
const AGENT_LOGIN = new RegExp(`^([0-9]+\\+)?((${AGENT})|[a-z-]*(${AGENT})[a-z-]*\\[bot\\])@users\\.noreply\\.github\\.com$`, "i");
const AGENT_BOT = new RegExp(`(${AGENT})[a-z-]*\\[bot\\]$`, "i");
function isPlaceholder(name, email) {
    const n = String(name || "").trim(), e = String(email || "").trim();
    return !n || !e || AGENT_NAME.test(n) || AGENT_BOT.test(n) || /@(anthropic|openai)\.com$/i.test(e) || AGENT_LOGIN.test(e);
}
const AGENT_LEAD = /^(claude|codex|chatgpt|openai|antigravity|gemini|copilot|cursor|devin|aider)\b/i;
function agentTrailer(who) {
    const m = /^(.*?)\s*<([^>]*)>/.exec(who);
    const n = (m ? m[1] : who).trim();
    return AGENT_LEAD.test(n) || (m ? isPlaceholder(n, m[2]) && !!n && !!m[2].trim() : AGENT_NAME.test(n) || AGENT_BOT.test(n));
}
const EMAIL_KEY = "gitguard.allowEmail";
function isPersonalEmail(email) {
    const e = String(email || "").trim();
    return !!e && !/@users\.noreply\.github\.com$/i.test(e) && !/@anthropic\.com$/i.test(e);
}
const EMAIL_HOW = "Dùng địa chỉ noreply của GitHub: `gh api user` (hoặc GitHub MCP `get_me`) rồi " +
    "`git config user.email \"<id>+<login>@users.noreply.github.com\"`; chỉ khi người dùng cho phép rõ ràng (người dùng tự chạy): `git config " + EMAIL_KEY + " true`.";
const emailWhy = (e, where) => `Email git${where || ""} "${e}" là địa chỉ cá nhân — lịch sử công khai sẽ lộ nó. ${EMAIL_HOW}`;

const path = require("node:path");

function isCloudSigning(cfg) {
    const c = cfg || {};
    return /(^|\/)home\/claude\//.test(String(c.key || "")) || /(^|\/)code-sign$/.test(String(c.program || ""));
}
const SIGN_KEY = /^(commit\.gpgsign|tag\.gpgsign|user\.signingkey|gpg\..+)$/i, SIGN_SET = /^(commit\.gpgsign|tag\.gpgsign|user\.signingkey|gpg\.[^=]+)=/i;
const SIGN_WHY = "Claude không đổi cấu hình ký commit (commit/tag.gpgsign, user.signingkey, gpg.*): máy đám mây ký bằng khoá của Claude — commit phải là của người dùng. Ký bằng khoá riêng: người dùng tự đặt.";

const GIT_LOOKUP = /(\$\(|`)\s*(command\s+-v|which|type\s+-[pP])\s+([\w./-]*\/)?git\s*(\)|`)/g;
const SHELL_NAME = "(?:(?:ba|z|da|k|fi|a)?sh|\\$\\{?SHELL\\}?)";
const DOC_TO_SHELL = new RegExp("(?:^|[\\s;&|(/])" + SHELL_NAME + "(?:\\s+-[oO]\\s+\\w+|\\s+-[^\\s<>|;&]+)*\\s*(?=$|[<>|;&)]|\\d[<>])"
    + "|(?:^|[\\s;&|(/])" + SHELL_NAME + "\\s[^|;&<]*(?:-\\w*s(?=\\s|$)|/dev/(?:stdin|fd/0))|(?:^|[\\s;&|(])(?:source|\\.)\\s+/dev/(?:stdin|fd/0)");
const TEXT_TO_SHELL = new RegExp("(?:^|[\\s;&|(])eval\\s|(?:^|[\\s;&|(/])" + SHELL_NAME + "\\s+(?:-\\S+\\s+)*-\\w*c\\s");
function docRunsInShell(text, at, eol) {
    const before = text.slice(0, at).replace(/\\\n/g, " "), start = before.lastIndexOf("\n") + 1;
    const head = before.slice(start);
    return TEXT_TO_SHELL.test(head) || DOC_TO_SHELL.test((head + text.slice(at, eol)).replace(/<<-?\s*(['"]?)\w+\1/g, "<<").replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, "TEXT"));
}
function segments(cmd, toShell) {
    const out = [], s = String(cmd || "").replace(GIT_LOOKUP, "git");
    let words = [], w = null, q = "", qbuf = "";
    const endWord = () => { if (w !== null) words.push(w); w = null; };
    const endSeg = () => { endWord(); if (words.length) out.push(words); words = []; };
    for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (q) {
            if (c === q) { if (q === '"' || q === "'") out.push(...quoted(segments(qbuf, TEXT_TO_SHELL.test(words.join(" ") + " ")))); q = ""; continue; }
            if (q === '"' && c === "\\" && i + 1 < s.length) { w += s[++i]; qbuf += s[i]; continue; }
            w += c; qbuf += c; continue;
        }
        if (c === "'" || c === '"') { q = c; qbuf = ""; if (w === null) w = ""; continue; }
        if (c === "\\" && i + 1 < s.length) { w = (w ?? "") + s[++i]; continue; }
        const hd = c === "<" && /^<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1/.exec(s.slice(i));
        if (hd) {
            endSeg();
            const nl = s.indexOf("\n", i), ends = new RegExp("^\\t*" + hd[2] + "$", "m");
            out.push(...segments(s.slice(i + hd[0].length, nl < 0 ? s.length : nl)).map(w => Object.assign(w, { quoted: false })));
            if (nl < 0) { i = s.length; continue; }
            const m = ends.exec(s.slice(nl + 1));
            if (toShell || docRunsInShell(s, i, nl)) out.push(...segments(s.slice(nl + 1, m ? nl + 1 + m.index : s.length), true));
            i = m ? nl + 1 + m.index + m[0].length : s.length;
            continue;
        }
        if (c === "$" && s[i + 1] === "(") { endSeg(); i++; continue; }
        if (/[;&|\n()`]/.test(c)) { endSeg(); continue; }
        if (/\s/.test(c)) { endWord(); continue; }
        w = (w ?? "") + c;
    }
    endSeg();
    return out.map(ws => {
        const r = ws.slice(), env = {};
        while (r.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(r[0])) { const a = r.shift(), k = a.indexOf("="); env[a.slice(0, k)] = a.slice(k + 1); }
        return Object.assign(r, { env, quoted: !!ws.quoted });
    });
}
const quoted = segs => segs.map(w => Object.assign(w, { quoted: true }));
function named(segs) {
    const vars = {};
    return segs.map(w => {
        if (!w.length) { Object.assign(vars, w.env); return w; }
        const m = /^\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?$/.exec(w[0]);
        if (m && m[1] in vars) { const r = Object.assign(w.slice(), { env: w.env, cd: w.cd, quoted: w.quoted }); r[0] = vars[m[1]]; return r; }
        return w;
    });
}
function sub(w) {
    let i = 1;
    while (i < w.length && w[i].startsWith("-")) i += /^(-C|-c|--git-dir|--work-tree|--namespace)$/.test(w[i]) ? 2 : 1;
    return w[i] || "";
}
const VALUED = "mFCct", ATTACHED = "uS";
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
const WRAP = /^(env|sudo|doas|command|exec|eval|nohup|time|nice|ionice|xargs|stdbuf|timeout|setsid|chronic|flock|watch|parallel|systemd-run|busybox|unshare|strace|ltrace|taskset|chrt|uwsm|app|dbus-run-session|setpriv|firejail|proot)$/;
const SHELL_WORD = /^(if|then|else|elif|while|until|do|coproc|!|\{)$/;
const FLOCK_ARG = /^(-w|-E|--timeout|--wait|--conflict-exit-code)$/;
const WRAP_ARG = /^(-u|-g|-n|-C|-c|-p|-s|-E|-I|-L|-d|--chdir|--user|--group|--adjustment|-k|--kill-after|--signal)$/;
function unwrap(seg) {
    const w = seg.slice(), env = Object.assign({}, seg.env);
    let cd = null;
    for (;;) {
        while (w.length > 1 && SHELL_WORD.test(w[0])) w.shift();
        while (w.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(w[0])) { const a = w.shift(), k = a.indexOf("="); env[a.slice(0, k)] = a.slice(k + 1); }
        if (!w.length || !WRAP.test(path.basename(w[0]))) return Object.assign(w, { env, cd, quoted: !!seg.quoted });
        const name = path.basename(w.shift());
        while (w.length && w[0].startsWith("-")) {
            const o = w.shift();
            if (name === "env" && o.startsWith("--chdir=")) cd = o.slice(8);
            else if ((name === "flock" ? FLOCK_ARG : WRAP_ARG).test(o) && !(name === "systemd-run" && o === "--user") && w.length) { const v = w.shift(); if (name === "env" && (o === "-C" || o === "--chdir")) cd = v; }
        }
        if (name === "timeout" && w.length && /^[0-9.]+[smhd]?$/.test(w[0])) w.shift();
        if ((name === "taskset" || name === "chrt") && w.length && /^[0-9a-fx,-]+$/i.test(w[0])) w.shift();
        if (name === "flock") w.shift();
    }
}
function runs(segs) {
    return segs.map(unwrap).flatMap(w => {
        const i = path.basename(w[0] || "") === "find" ? w.findIndex(a => /^-(exec|execdir|ok|okdir)$/.test(a)) : -1;
        return i < 0 ? [w] : [w, unwrap(Object.assign(w.slice(i + 1), { env: w.env, quoted: w.quoted }))];
    });
}

const MAKES = /^(commit|merge|revert|cherry-pick|am|rebase|pull|commit-tree|notes|update-ref|replace)$/;
const STASH_READS = /^(list|show)$/;
function ops(cmd, cwd) {
    const res = [], vars = {};
    let here = cwd || ".";
    const home = process.env.HOME || "/";
    const expand = d => d.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}|\$([A-Za-z_][A-Za-z0-9_]*)/g, (m, a, b) => {
        const k = a || b; return k in vars ? vars[k] : process.env[k] !== undefined ? process.env[k] : m;
    });
    const at = (base, d) => { d = expand(d); return path.resolve(base, d === "~" ? home : d.startsWith("~/") ? path.join(home, d.slice(2)) : d); };
    for (const w of named(runs(segments(cmd)))) {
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
        else if (sub === "pull" && rest.includes("--ff-only")) continue;
        else if (MAKES.test(sub) || (sub === "tag" && rest.some(a => /^-(a|s|m|F|-annotate|-sign|-message)/.test(a))))
            res.push({ kind: "commit", dir });
    }
    return res;
}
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

function badMessage(text) {
    const c = String(text || "");
    for (const tr of c.matchAll(/^(Co-Authored|Co-Developed|Assisted|Generated|Signed-off|Reviewed|Acked|Tested|Helped|Suggested)-By:[ \t]*([^\n]*)/gim))
        if (agentTrailer(tr[2])) return `Không thêm dòng ${tr[1]}-By của agent (${tr[2].trim()}).`;
    const gen = new RegExp(`(Generated|Created|Made|Written|Built) (with|by|using) \\[?(${AGENT})\\b`, "i").exec(c);
    if (gen) return `Không thêm dòng "${gen[1]} ${gen[2]} ${gen[3]}".`;
    if (/claude\.ai\/code\/(session|project)|chatgpt\.com\/codex\/tasks|jules\.google\.com\/task/i.test(c)) return "Không ghi link phiên / task của agent (Claude, Codex, Jules…) vào commit/PR.";
    if (/Requested by \*\*/i.test(c)) return "Không ghi dòng \"Requested by **…**\" (tên người dùng) vào commit/PR.";
    return "";
}
function bodyFiles(cmd) {
    const fs = require("node:fs"), out = [], vars = {}, files = [];
    const expand = v => v.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}|\$([A-Za-z_][A-Za-z0-9_]*)/g, (m, a, b) => { const k = a || b; return k in vars ? vars[k] : process.env[k] !== undefined ? process.env[k] : m; });
    let stdin = false;
    for (const w of runs(segments(cmd))) {
        if (!w.length) { Object.assign(vars, w.env); continue; }
        if (!/(^|\/)(git|gh)$/.test(w[0] || "")) continue;
        for (let i = 1; i < w.length; i++) {
            const eq = /^(--body-file|--file|--notes-file|--input)=(.+)$/.exec(w[i]);
            let f = eq ? eq[2] : /^(-F|--file|--body-file|--notes-file|--input)$/.test(w[i]) ? w[i + 1] : null;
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
    for (const m of String(cmd).matchAll(/<\(\s*cat\s+([^)]*)\)/g)) files.push(...m[1].trim().split(/\s+/).filter(a => !a.startsWith("-")).map(a => expand(a.replace(/^["']|["']$/g, ""))));
    for (const f of files) {
        try { out.push(fs.readFileSync(f.replace(/^~(?=\/)/, require("node:os").homedir()), "utf8")); } catch (e) { }
    }
    return out.join("\n");
}
function strings(v) {
    if (typeof v === "string") return [v];
    if (v && typeof v === "object") return Object.values(v).flatMap(strings);
    return [];
}
function withoutText(cmd) {
    let s = String(cmd || "");
    s = s.replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n[ \t]*\2[ \t]*(?=\n|\)|$)/g, (doc, q, tag, at, all) => {
        const nl = doc.indexOf("\n");
        return docRunsInShell(all, at, at + nl) ? doc.slice(nl) : "<<DOC";
    });
    return s.replace(/(^|\s)(-[A-Za-z]*m|--message|-b|--body|-t|--title|--notes)(=|\s+)("(?:[^"\\]|\\.)*"|'[^']*')/g, "$1$2 MSG");
}
function looseSegments(cmd) {
    return withoutText(cmd).replace(/["'\\]/g, "").split(/[;&|\n]+|\$\(|`/).map(x => x.trim()).filter(Boolean);
}
const READS = /^(grep|rg|egrep|fgrep|cat|head|tail|less|more|wc|diff|echo|printf|ls|stat)$/;
const CONFIG_READ = /\bconfig\s+(--(global|local|system|worktree)\s+)?((--get(-all|-regexp)?|get|--show-origin|-l|--list)\b|[\w-]+(\.[\w-]+)+\s*$)/;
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
    if (/(^|[\s;&|(])(python[0-9.]*|node|perl|ruby|php)\s+(-[A-Za-z]*[ce]\b|--eval\b|-\s|-$)/.test(c)
        && /\bgit\b/.test(c) && /(['"\s,]-c['"\s,]|\bconfig\b)/.test(c) && (/hook/i.test(c) || /Path/.test(c)))
        return "Không chạy git với cấu hình ghép từ nhiều mảnh trong python -c / node -e / perl -e: git-guard không đọc được lệnh bên trong. Viết thẳng lệnh git ra.";
    return "";
}
function forbidden(cmd) {
    const c = String(cmd || "");
    const gits = named(runs(segments(c))).filter(w => /(^|\/)git$/.test(w[0] || ""));
    if (gits.some(w => w.some(a => /^--no-ve(r(i(fy?)?)?)?$/.test(a)))) return "Không dùng --no-verify: hook kiểm tác giả của repo phải chạy.";
    if (gits.some(w => /^(send-pack|http-push)$/.test(sub(w)))) return "Không dùng git send-pack / http-push: dùng git push (hook pre-push kiểm tác giả phải chạy).";
    const hooksOff = w => w.some((a, i) => /^(core\.hooksPath|include(If\..*)?\.path)=/i.test(a) && w[i - 1] === "-c" || /^--config-env/.test(a))
        || (w.includes("config") && w.some(a => /^core\.hooksPath$/i.test(a)) && !w.includes("--get") && w.length > w.findIndex(a => /^core\.hooksPath$/i.test(a)) + 1)
        || (w.includes("config") && w.some(a => /^--unset/.test(a)) && w.some(a => /^core\.hooksPath$/i.test(a)));
    const viaInclude = w => w.includes("config") && !w.some(a => /^--get/.test(a)) && w.some(a => /^include(If\..*)?\.path$/i.test(a));
    const unsetNew = w => w.includes("config") && w.includes("unset") && w.some(a => /^core\.hooksPath$/i.test(a));
    const worktreeCfg = w => w.includes("config") && w.some(a => /^extensions\.worktreeConfig$/i.test(a)) && !w.some(a => /^--get/.test(a));
    if (gits.some(worktreeCfg)) return "Không bật extensions.worktreeConfig: tệp cấu hình riêng của worktree đặt được core.hooksPath ngoài tầm hook.";
    if (gits.some(w => viaInclude(w) || unsetNew(w))) return "Không đổi core.hooksPath (kể cả qua include.path / includeIf / git config unset): hook kiểm tác giả phải chạy.";
    const varKey = w => w.some((a, i) => (w[i - 1] === "-c" && /\$/.test(a.split("=")[0])) || /^-c.*\$.*=/.test(a.split("=")[0] + "="));
    if (gits.some(hooksOff) || gits.some(varKey) || /(^|[\s;&|(])GIT_CONFIG_(COUNT|KEY_\d+|VALUE_\d+|PARAMETERS)=/.test(c))
        return "Không đổi core.hooksPath / cấu hình git qua biến môi trường: hook kiểm tác giả của repo phải chạy.";
    const aliasSet = w => w.some((a, i) => (/^alias\./i.test(a) && w[i - 1] === "-c") || /^-calias\./i.test(a))
        || (w.includes("config") && !w.some(a => /^(--get|--get-all|--get-regexp|-l|--list|get|--show-origin|--unset|--unset-all|unset)$/.test(a))
            && w.some((a, i) => /^alias\./i.test(a) && w.length > i + 1));
    if (gits.some(aliasSet)) return "Không tạo alias git (-c alias.* / git config alias.*): lệnh git mà alias chạy nằm ngoài tầm kiểm tra của git-guard.";
    const loose = looseWhy(c);
    if (loose) return loose;
    const hidden = hiddenRunWhy(c);
    if (hidden) return hidden;
    const run = named(commands(c)).filter(w => /(^|\/)git$/.test(w[0] || ""));
    if (run.some(w => w.includes("config") && w.some((a, i) => /^(--)?(remove|rename)-section$/.test(a) && /^core$/i.test(w[i + 1] || ""))))
        return "Không xoá / đổi tên mục [core] của cấu hình git: core.hooksPath (hook kiểm tác giả) nằm ở đó.";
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
    const ghApi = runs(segments(c)).filter(w => /(^|\/)gh$/.test(w[0] || "") && w[1] === "api");
    if (ghApi.some(w => w.some(a => /^(author|committer)[[.]/i.test(a))) || (ghApi.length && /"(author|committer)"\s*:/.test(bodyFiles(c))))
        return "Không tự đặt author / committer qua gh api: commit tạo trên GitHub phải đứng tên tài khoản đang đăng nhập.";
    if (gits.some(w => sub(w) === "commit" && w.slice(w.indexOf("commit") + 1).some(a => /^--au(t(h(or?)?)?)?(=|$)/.test(a)))) return "Không tự đặt tác giả (--author): commit đứng tên danh tính git của người đang làm việc.";
    if (/\bgit\b[^\n;&|]*\s-c\s+["']?user\.(name|email)/.test(c)) return "Không tự đặt danh tính bằng -c user.*: dùng git config user.name/user.email của máy.";
    if (/\bGIT_(AUTHOR|COMMITTER)_(NAME|EMAIL)=/.test(c)) return "Không tự đặt danh tính bằng GIT_AUTHOR_*/GIT_COMMITTER_*.";
    if (commit || /\bgh\s+(pr|issue|release|api)\b/.test(c)) return badMessage(c + "\n" + newlines(c) + "\n" + bodyFiles(c));
    return "";
}
function newlines(c) {
    return String(c).replace(/\\(?:n|r\\n|x0[aA]|0?12|u000[aA])/g, "\n");
}

const GUARDED = /(^|\/)(\.githooks(\/|$)|git-guard\.js$|\.git\/config(\.worktree)?$|\.gitconfig$|\.config\/git\/config$|\.claude\/settings(\.local)?\.json$)/;
const GIT_CONFIG_FILE = /(^|\/)(\.gitconfig|\.config\/git\/config|\.git\/config(\.worktree)?)$/;
const HURTS = /^(rm|rmdir|unlink|mv|chmod|chown|chgrp|chattr|truncate|shred|ln|tee|dd)$/;
const INTERP_WRITES = /\bopen\s*\([^)]*,\s*['"`][^'"`]*[wax+]|\.open\s*\(\s*['"`][^'"`]*[wax+]|write|append|unlink|remove|\brm(dir|tree|Sync)?\b|\brename|\breplace\s*\(|chmod|chown|truncate|symlink|\blink|copy|move|shutil|\bsystem\b|popen|subprocess|spawn|\bexec|child_process|\beval\b|File\.(write|delete|open)|>\s*\$|\bmkdir/;
function commands(cmd) {
    const segs = segments(cmd);
    const shell = segs.some(w => !w.quoted && w.some(a => /^(bash|sh|zsh|dash|fish|eval|ssh)$/.test(path.basename(a))));
    return runs(segs.filter(w => shell || !w.quoted));
}
function hooksTouched(cmd) {
    let cdTo = "";
    for (const w of commands(cmd)) {
        if (!w.length) continue;
        if (w[0] === "cd" || w[0] === "pushd") { cdTo = w[1] || ""; continue; }
        const hit = a => { a = a.replace(/^of=/, ""); return GUARDED.test(a) || GUARDED.test(path.join(cdTo, a)) ? a : ""; };
        for (let i = 0; i < w.length; i++) {
            const m = /^\d*>>?\|?(.*)$/.exec(w[i]);
            const t = m && (m[1] || w[i + 1] || "");
            if (t && hit(t)) return hit(t);
        }
        const name = path.basename(w[0]);
        const gsub = name === "git" ? w.slice(1).find((a, i, r) => !a.startsWith("-") && !/^(-C|-c|--git-dir|--work-tree)$/.test(r[i - 1] || "")) : "";
        const edits = HURTS.test(name) || /^(rm|mv|checkout|restore)$/.test(gsub || "")
            || (/^(sed|perl)$/.test(name) && w.some(a => /^-[a-zA-Z]*i/.test(a) || a.startsWith("--in-place")));
        if (edits) for (const a of w.slice(1)) if (!a.startsWith("-") && hit(a)) return hit(a);
        if (name === "find" && w.some(a => /^-(delete|exec|execdir|ok|okdir)$/.test(a)))
            for (const a of w.slice(1)) { if (a.startsWith("-")) break; if (hit(a) || hit(a.replace(/\/+$/, "") + "/x")) return a; }
        if (/^(cp|install|rsync)$/.test(name)) {
            const args = w.slice(1), t = args.findIndex(a => a === "-t" || a === "--target-directory");
            const dest = t >= 0 ? args[t + 1] || "" : (args.filter(a => !a.startsWith("-")).pop() || "");
            const eqT = args.map(a => /^--target-directory=(.+)$/.exec(a)).find(Boolean);
            const srcs = args.filter((a, i) => !a.startsWith("-") && a !== dest && args[i - 1] !== "-t");
            const sync = srcs.length && srcs.every(a => hit(a));
            for (const x of [dest, eqT ? eqT[1] : ""]) if (x && !sync && (hit(x) || hit(x.replace(/\/+$/, "") + "/x"))) return x;
        }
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

function verdict(cmd, id, cwd) {
    const f = forbidden(cmd);
    if (f) return f;
    for (const op of ops(cmd, cwd || ".")) {
        const me = typeof id === "function" ? id(op.dir, op.kind, op) : id;
        if (me.allow || me.unknown) continue;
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

function fromGithub(u) {
    if (!u || !u.login || !u.id) return null;
    return { name: u.name || u.login, email: `${u.id}+${u.login}@users.noreply.github.com` };
}

function git(cwd, args, timeout) {
    try { return execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: timeout || 5000 }).trim(); }
    catch (e) { return null; }
}
function parseIdent(s) { const m = /^(.*?)\s*<([^>]*)>/.exec(String(s || "")); return m ? { name: m[1], email: m[2] } : { name: "", email: "" }; }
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
    const pick = isPlaceholder(a.name, a.email) || (!isPlaceholder(c.name, c.email) && (isPersonalEmail(a.email) || !isPersonalEmail(c.email))) ? a : c;
    return Object.assign(pick, { allow, allowEmail });
}
function unpushed(cwd, refs) {
    const out = git(cwd, ["log", "--ignore-missing", ...(refs && refs.length ? refs : ["--branches"]), "--not", "--remotes", "--format=%an%x00%ae"]) || "";
    return out.split("\n").filter(Boolean).map(l => { const [name, email] = l.split("\0"); return { name, email }; });
}

const HOOKS = ".githooks";
function hasOurGuard(top) {
    const fs = require("node:fs"), own = path.join(__dirname, "..");
    try {
        if (fs.realpathSync(top) === fs.realpathSync(own)) return true;
        const names = fs.readdirSync(path.join(own, HOOKS)).sort();
        return names.join() === fs.readdirSync(path.join(top, HOOKS)).sort().join()
            && [...names.map(n => path.join(HOOKS, n)), "scripts/git-guard.js"].every(f => fs.readFileSync(path.join(top, f)).equals(fs.readFileSync(path.join(own, f))));
    } catch (e) { return false; }
}
function ensureHooks(cwd) {
    const top = git(cwd, ["rev-parse", "--show-toplevel"]);
    if (!top) return "";
    const cur = git(cwd, ["config", "core.hooksPath"]);
    if (!require("node:fs").existsSync(path.join(top, HOOKS)))
        return cur === HOOKS ? `[git-guard] Bản checkout này không có ${HOOKS}/ (commit cũ hay worktree?): core.hooksPath trỏ vào thư mục không tồn tại, hook kiểm tác giả không chạy. Checkout lại nhánh có ${HOOKS}/.` : "";
    if (cur === HOOKS) return "";
    if (cur) return `[git-guard] core.hooksPath của repo này là "${cur}", không phải ${HOOKS}: hook kiểm tác giả không chạy.`;
    if (hasOurGuard(top)) git(cwd, ["config", "core.hooksPath", HOOKS]);
    return "";
}
function signingCfg(cwd) {
    return { key: git(cwd, ["config", "user.signingkey"]) || "", program: git(cwd, ["config", "gpg.ssh.program"]) || "" };
}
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
    if (!warn && git(cwd, ["config", "core.hooksPath"]) === null && require("node:fs").existsSync(path.join(cwd, "scripts/git-guard.js")))
        console.log("[git-guard] Hook của repo này khác bản đang chạy nên chưa được bật. Chạy bản của chính repo đó: node scripts/git-guard.js session");
    const sign = ensureNoCloudSign(cwd);
    if (sign) console.log(sign);
    const id = identity(cwd);
    const personal = !id.allowEmail && isPersonalEmail(id.email);
    if ((!isPlaceholder(id.name, id.email) || id.allow) && !personal) return;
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

const GH_OPS = /^(create|update|merge)_pull_request|^(create|update)_issue$|^(sub_)?issue_write$|^(add|update)_issue_comment$|^add_comment_to_pending_review$|^add_reply_to_pull_request_comment$|pull_request_review|^create_or_update_file$|^push_files$|^(create|update)_gist$|^create_release$|^(create|add)_discussion(_comment)?$|^create_branch$|^create_repository$/;
function isGithubTool(name) {
    const m = /^mcp__(.*)__([^_].*?)$/.exec(String(name || ""));
    return !!m && (/github/i.test(m[1]) || GH_OPS.test(m[2]));
}
const MCP_WRITES = /write|edit|create|append|insert|replace|patch|move|copy|rename|save/i;
function pretool(input) {
    let j = {};
    try { j = JSON.parse(input || "{}"); } catch (e) { return 0; }
    if (isGithubTool(j.tool_name)) {
        const bad = badMessage(strings(j.tool_input).join("\n"));
        if (bad) { process.stderr.write("[git-guard] " + bad + "\n"); return 2; }
        return 0;
    }
    const viaMcp = /^mcp__/.test(j.tool_name || "");
    if (/^(Write|Edit|MultiEdit)$/.test(j.tool_name || "") || (viaMcp && MCP_WRITES.test(j.tool_name.split("__").pop()))) {
        const f = String((j.tool_input && (j.tool_input.destination || j.tool_input.file_path || j.tool_input.path)) || "");
        const text = strings([j.tool_input && j.tool_input.content, j.tool_input && j.tool_input.new_string,
            ((j.tool_input && j.tool_input.edits) || []).map(e => e && e.new_string)]).join("\n");
        if (!/(^|\/)tests\/(gitguard|repo-identity)\.test\.js$/.test(f) && text.split("\n").some(l =>
            (/core\.hooksPath/i.test(l) && /\b(commit|push|merge|rebase|am|cherry-pick|revert)\b/.test(l)) || /(^|[\s"'])--no-verify\b/.test(l))) {
            process.stderr.write("[git-guard] Không ghi tệp chạy git commit/push với core.hooksPath đổi hoặc --no-verify (" + f + "): hook kiểm tác giả phải chạy.\n");
            return 2;
        }
        if (!GIT_CONFIG_FILE.test(f)) return 0;
        process.stderr.write("[git-guard] Không sửa tệp cấu hình git (" + f + ") bằng công cụ ghi tệp: alias hay core.hooksPath đặt ở đó nằm ngoài tầm git-guard. Nhờ người dùng tự sửa.\n");
        return 2;
    }
    const typed = j.tool_input && j.tool_input.input;
    const cmd = (j.tool_input && j.tool_input.command) || (viaMcp && typeof typed === "string" ? typed : "");
    if (!cmd) return 0;
    const cwd = j.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd();
    for (const o of ops(cmd, cwd)) {
        const w = ensureHooks(o.dir); ensureNoCloudSign(o.dir);
        if (w) { process.stderr.write(w + " Đặt lại: git config --local core.hooksPath .githooks (và gỡ chỗ đặt khác).\n"); return 2; }
    }
    const why = verdict(cmd, (dir, kind, op) => Object.assign(identity(dir), kind === "push" ? { authors: unpushed(dir, op && op.refs) } : {}), cwd);
    if (!why) return 0;
    process.stderr.write("[git-guard] " + why + "\n");
    return 2;
}

const ZERO = /^0+$/;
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
        const replay = priv && !isPersonalEmail(f[4]) ? " Nếu đang áp lại commit cũ và user.email đã đúng: cherry-pick với -n rồi commit lại." : "";
        if (priv) return `Commit ${f[0].slice(0, 7)} mang email cá nhân "${priv}". ${EMAIL_HOW}${replay} ${then}`;
        const bad = badMessage(f[5]);
        if (bad) return `Commit ${f[0].slice(0, 7)}: ${bad}`;
    }
    return "";
}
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
        const held = (git(cwd, ["ls-remote", args[1] || args[0] || "origin"], 30000) || "").split("\n")
            .map(l => l.split(/\s+/)[0]).filter(h => /^[0-9a-f]{40,64}$/.test(h));
        for (const line of String(stdin || "").split("\n")) {
            const [, local, , remote] = line.trim().split(/\s+/);
            if (!local || ZERO.test(local)) continue;
            if (local === remote) continue;
            const tagWhy = judgeTag(cwd, local, allow, allowEmail, "Sửa rồi mới push.");
            if (tagWhy) return tagWhy;
            const range = ["--ignore-missing", local, ...(remote && !ZERO.test(remote) ? ["^" + remote] : []), "--not", ...new Set(held)];
            const why = judgeLog(cwd, range, allow, allowEmail, "Sửa rồi mới push.");
            if (why) return why;
        }
    }
    if (name === "reference-transaction" && args[0] === "prepared") {
        const pa = parentArgv();
        const remote = FETCHES.test(pa[0] || "") && !(/^(fetch|pull|remote)$/.test(pa[0]) && fetchSourceLocal(pa,
            n => git(cwd, ["ls-remote", "--get-url", n]), (git(cwd, ["remote"]) || "").split("\n").filter(Boolean)));
        const news = new Set();
        for (const line of String(stdin || "").split("\n")) {
            const [, nw, ref] = line.trim().split(/\s+/);
            if (!nw || !/^[0-9a-f]{40,64}$/.test(nw) || ZERO.test(nw) || !ref || ref === "refs/stash") continue;
            if (remote && !/^(HEAD$|refs\/heads\/)/.test(ref)) continue;
            news.add(nw);
        }
        if (!news.size) return "";
        const me = parseIdent(git(cwd, ["var", "GIT_COMMITTER_IDENT"])).email.toLowerCase();
        return judgeLog(cwd, [...news, "--not", "--branches", "--remotes", "--tags"], allow, allowEmail, "Không đưa commit đó lên nhánh.", e => String(e).toLowerCase() === me);
    }
    return "";
}

const FETCHES = /^(fetch|pull|push|remote|clone|fetch-pack|send-pack|receive-pack)$/;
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
    if (pa[0] === "remote") words.splice(0, 1);
    const sources = many ? (words.length ? words : names) : words.length ? [words[0]] : names;
    return sources.some(s => !net(url(s) || s));
}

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
