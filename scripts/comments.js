#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const USAGE = `comments.js [--fix] [file…]
  no file: every tracked source file. Lists the comments found (exit 1); --fix removes them.
  Kept: what a tool reads (KEEP, module headers), a TODO, the only thing in an empty catch block. Not code: templates/, assets/, the user configuration under home/.`;

const LANG = { js: "js", mjs: "js", qml: "js", go: "go", c: "c", h: "c", frag: "c", vert: "c", css: "css", html: "xml", svg: "xml", xml: "xml",
    sh: "sh", py: "py", yml: "yml", yaml: "yml", toml: "toml", fish: "fish" };

const KEEP = {
    js: /^\/\/@ (pragma|if|elif|else|endif)\b|^\/\/ eslint-disable-next-line [\w-]+$/,
    go: /^\/\/go:\w+ /,
    c: /^$/, css: /^$/, xml: /^$/,
    sh: /^# shellcheck (shell|source|disable)=\S+$/,
    py: /^$/,
    yml: /^# v[\d.]+$/,
    toml: /^$/, fish: /^$/,
};
const TODO = /^(\/\/|\/\*|#|<!--)[ \t]*TODO\b/;
const MODULE = /^# (title|desc|detail|warn|default|group|required|option|label|hint|when)(\[(en|zh)\])?:/;

const isWord = c => c !== undefined && /[\p{L}\p{N}_$]/u.test(c);

function cLike(s, o) {
    const out = [], stack = [];
    let i = 0, prev = "", word = "";
    const value = () => prev === "word" ? !/^(return|typeof|case|in|of|delete|void|throw|new|else|do|instanceof|yield|await)$/.test(word) : prev === ")" || prev === "]" || prev === "}" || prev === "str";
    const quoted = (q, esc) => {
        i++;
        while (i < s.length && s[i] !== q) i += esc && s[i] === "\\" ? 2 : 1;
        i++; prev = "str";
    };
    const template = () => {
        while (i < s.length) {
            if (s[i] === "\\") i += 2;
            else if (s[i] === "`") { i++; prev = "str"; return; }
            else if (s[i] === "$" && s[i + 1] === "{") { i += 2; stack.push("tpl"); prev = "{"; return; }
            else i++;
        }
    };
    while (i < s.length) {
        const c = s[i], d = s[i + 1];
        if (c === "/" && d === "/" && o.line) {
            let e = s.indexOf("\n", i); if (e < 0) e = s.length;
            out.push([i, e]); i = e;
        } else if (c === "/" && d === "*") {
            let e = s.indexOf("*/", i + 2); e = e < 0 ? s.length : e + 2;
            out.push([i, e]); i = e;
        } else if (c === '"' || (c === "'")) quoted(c, true);
        else if (c === "`" && o.template) { i++; template(); }
        else if (c === "`" && o.raw) quoted("`", false);
        else if (c === "/" && o.regex && !value()) {
            let cls = false; i++;
            while (i < s.length && (cls || s[i] !== "/") && s[i] !== "\n") {
                if (s[i] === "\\") i++; else if (s[i] === "[") cls = true; else if (s[i] === "]") cls = false;
                i++;
            }
            i++; while (isWord(s[i])) i++;
            prev = "str";
        } else if (o.template && isWord(c)) {
            const b = i; while (isWord(s[i])) i++;
            word = prev === "." ? "" : s.slice(b, i); prev = "word";
        } else {
            if (c === "{") stack.push("{");
            else if (c === "}" && stack.pop() === "tpl") { i++; template(); continue; }
            if (!/\s/.test(c)) prev = c;
            i++;
        }
    }
    return out;
}

function shell(s) {
    const out = [], docs = [];
    let i = 0;
    const heredocs = () => {
        while (docs.length) {
            const { word, tabs } = docs.shift();
            while (i < s.length) {
                let e = s.indexOf("\n", i); if (e < 0) e = s.length;
                const line = s.slice(i, e); i = Math.min(e + 1, s.length);
                if ((tabs ? line.replace(/^\t+/, "") : line) === word) break;
            }
        }
    };
    const dollar = () => {
        const n = s[i + 1];
        if (n === "(" && s[i + 2] === "(") { i += 3; arith(); }
        else if (n === "(") { i += 2; code(")"); }
        else if (n === "{") { i += 2; brace(); }
        else i += 2;
    };
    const arith = () => {
        let depth = 2;
        while (i < s.length && depth) {
            if (s[i] === "$") { dollar(); continue; }
            if (s[i] === "(") depth++; else if (s[i] === ")") depth--;
            i++;
        }
    };
    const dq = () => {
        i++;
        while (i < s.length && s[i] !== '"') {
            if (s[i] === "\\") i += 2;
            else if (s[i] === "$" && /[({]/.test(s[i + 1] || "")) dollar();
            else if (s[i] === "`") { i++; code("`"); }
            else i++;
        }
        i++;
    };
    const sq = () => { i = s.indexOf("'", i + 1); i = i < 0 ? s.length : i + 1; };
    const ansi = () => { i += 2; while (i < s.length && s[i] !== "'") i += s[i] === "\\" ? 2 : 1; i++; };
    const brace = () => {
        while (i < s.length && s[i] !== "}") {
            if (s[i] === "\\") i += 2;
            else if (s[i] === '"') dq();
            else if (s[i] === "'") sq();
            else if (s[i] === "$" && s[i + 1] === "'") ansi();
            else if (s[i] === "$" && /[({]/.test(s[i + 1] || "")) dollar();
            else if (s[i] === "`") { i++; code("`"); }
            else i++;
        }
        i++;
    };
    const code = end => {
        let cases = 0, start = true, command = true;
        while (i < s.length) {
            const c = s[i];
            if (c === end && !(end === ")" && cases)) { i++; return; }
            if (c === "\n") { i++; heredocs(); start = command = true; }
            else if (c === "#" && start) {
                let e = s.indexOf("\n", i); if (e < 0) e = s.length;
                if (end === "`") { const q = s.indexOf("`", i); if (q >= 0 && q < e) e = q; }
                out.push([i, e]); i = e;
            } else if (c === "\\") { if (s[i + 1] !== "\n") start = command = false; i += 2; }
            else if (c === "'") { sq(); start = command = false; }
            else if (c === '"') { dq(); start = command = false; }
            else if (c === "`") { i++; code("`"); start = command = false; }
            else if (c === "$" && s[i + 1] === "'") { ansi(); start = command = false; }
            else if (c === "$") { dollar(); start = command = false; }
            else if (c === "(" && s[i + 1] === "(" && command) { i += 2; arith(); start = false; }
            else if (c === "(") { i++; code(")"); start = true; command = true; }
            else if (c === "<" && s[i + 1] === "<" && s[i + 2] === "<") { i += 3; start = true; }
            else if (c === "<" && s[i + 1] === "<") {
                const m = /^<<(-?)[ \t]*(\\?[\w.@%+-]+|'[^'\n]*'|"[^"\n]*")/.exec(s.slice(i, i + 200));
                if (!m) { i += 2; continue; }
                docs.push({ word: m[2].replace(/^\\|['"]/g, ""), tabs: m[1] === "-" });
                i += m[0].length; start = false;
            } else if (/[ \t]/.test(c)) { i++; start = true; }
            else if (/[;&|)<>]/.test(c)) { i++; start = true; if (!/[<>]/.test(c)) command = true; }
            else {
                const b = i; while (i < s.length && !/[\s;&|()<>'"`$\\]/.test(s[i])) i++;
                if (start && s.slice(b, i) === "=~") {
                    while (/[ \t]/.test(s[i] || "")) i++;
                    for (let depth = 0; i < s.length && s[i] !== "\n" && (depth || !/\s/.test(s[i]));) {
                        if (s[i] === "\\") i += 2;
                        else if (s[i] === '"') dq();
                        else if (s[i] === "'") sq();
                        else if (s[i] === "$" && /[({]/.test(s[i + 1] || "")) dollar();
                        else { if (s[i] === "(") depth++; else if (s[i] === ")") depth--; i++; }
                    }
                    continue;
                }
                const w = s.slice(b, i), whole = start && !/['"`$\\]/.test(s[i] || "");
                if (whole && command && w === "case") cases++;
                else if (whole && command && w === "esac" && cases) cases--;
                command = whole && command && /^(if|then|else|elif|do|while|until|!|\{|time)$/.test(w);
                if (whole && w === "in" && cases) command = true;
                start = false;
            }
        }
    };
    code("");
    return out;
}

function python(s) {
    const out = [];
    let i = 0, depth = 0, fresh = true;
    while (i < s.length) {
        const c = s[i];
        const m = /^([rbuf]{0,2})("""|'''|"|')/i.exec(s.slice(i, i + 5));
        if (c === "#") {
            let e = s.indexOf("\n", i); if (e < 0) e = s.length;
            out.push([i, e]); i = e;
        } else if (m && !isWord(s[i - 1])) {
            const b = i, q = m[2]; i += m[0].length;
            while (i < s.length && !s.startsWith(q, i)) i += s[i] === "\\" ? 2 : 1;
            i += q.length;
            if (fresh && !depth && /^[ \t]*(#.*)?(\n|$)/.test(s.slice(i, i + 200))) out.push([b, i]);
            fresh = false;
        } else {
            if (/[([{]/.test(c)) depth++; else if (/[)\]}]/.test(c)) depth--;
            if (c === "\n") fresh = !depth; else if (!/\s/.test(c)) fresh = false;
            i++;
        }
    }
    return out;
}

function hash(s, triple) {
    const out = [];
    let i = 0;
    while (i < s.length) {
        const c = s[i];
        if (triple && (s.startsWith('"""', i) || s.startsWith("'''", i))) { const e = s.indexOf(s.slice(i, i + 3), i + 3); i = e < 0 ? s.length : e + 3; }
        else if ((c === '"' || c === "'") && !isWord(s[i - 1])) {
            let e = i + 1; while (e < s.length && s[e] !== c && (triple || s[e] !== "\n")) e += s[e] === "\\" && c === '"' ? 2 : 1;
            i = e + 1;
        } else if (c === "#" && (i === 0 || /\s/.test(s[i - 1]))) {
            let e = s.indexOf("\n", i); if (e < 0) e = s.length;
            out.push([i, e]); i = e;
        } else i++;
    }
    return out;
}

const markup = s => [...s.matchAll(/<!--[\s\S]*?-->/g)].map(m => [m.index, m.index + m[0].length]);

function ranges(src, lang) {
    if (lang === "js") return cLike(src, { line: true, template: true, regex: true });
    if (lang === "go") return cLike(src, { line: true, raw: true });
    if (lang === "c") return cLike(src, { line: true });
    if (lang === "css") return cLike(src, {});
    if (lang === "xml") return markup(src);
    if (lang === "sh") return shell(src);
    if (lang === "py") return python(src);
    return hash(src, lang !== "yml");
}

function blanked(src, found) {
    let out = src;
    for (const [b, e] of found) out = out.slice(0, b) + out.slice(b, e).replace(/[^\n]/g, " ") + out.slice(e);
    return out;
}

function comments(src, lang, file = "") {
    const module = lang === "sh" && /(^|\/)modules\/[^/]+\.sh$/.test(file), head = module ? /^(#.*\n)*/.exec(src)[0].length : 0;
    const found = ranges(src, lang), code = lang === "js" ? blanked(src, found) : "";
    const inEmptyCatch = (b, e) => code !== "" && /\bcatch\s*(\([^()]*\))?\s*\{\s*$/.test(code.slice(0, b)) && /^\s*\}/.test(code.slice(e));
    return found.filter(([b, e]) => {
        const t = src.slice(b, e);
        if (b === 0 && t.startsWith("#!")) return false;
        if (b < head && MODULE.test(t)) return false;
        if (TODO.test(t) || inEmptyCatch(b, e)) return false;
        return !KEEP[lang].test(t);
    });
}

function strip(src, lang, file) {
    const found = comments(src, lang, file);
    let out = src;
    for (const [b, e] of found.reverse()) {
        const ls = out.lastIndexOf("\n", b - 1) + 1;
        let le = out.indexOf("\n", e); if (le < 0) le = out.length;
        const before = out.slice(ls, b), after = out.slice(e, le);
        if (!before.trim() && !after.trim()) {
            const above = /(^|\n)[ \t]*\n$/.test(out.slice(0, ls)) || ls === 0, below = out.slice(le + 1);
            out = out.slice(0, ls) + (above ? below.replace(/^([ \t]*\n)+/, "") : below);
        } else if (!after.trim()) out = out.slice(0, b).replace(/[ \t]+$/, "") + out.slice(le);
        else if (!before.trim()) out = out.slice(0, b) + after.trimStart() + out.slice(le);
        else out = out.slice(0, b).replace(/[ \t]+$/, "") + (/^[ \t]*[,;)\]]/.test(after) || /[([][ \t]*$/.test(out.slice(0, b)) ? "" : " ") + after.trimStart() + out.slice(le);
    }
    return out;
}

function langOf(file, head) {
    if (/^(templates|assets)\//.test(file)) return "";
    if (/^home\//.test(file) && !/^home\/\.local\/share\//.test(file) && !/\.fish$/.test(file)) return "";
    const ext = path.extname(file).slice(1);
    if (LANG[ext]) return LANG[ext];
    if (path.basename(file) === "PKGBUILD" || /^#!.*\b(sh|bash)\b/.test(head)) return "sh";
    if (/^#!.*\bnode\b/.test(head)) return "js";
    return /^#!.*\bpython/.test(head) ? "py" : "";
}

function sources(root) {
    return execFileSync("git", ["ls-files", "-z", "-co", "--exclude-standard"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 }).split("\0")
        .filter(f => f && !/\.(md|wav|jpe?g|png|txt|gif|webp)$/.test(f) && fs.existsSync(path.join(root, f)) && fs.lstatSync(path.join(root, f)).isFile());
}

module.exports = { comments, strip, ranges, langOf, sources };

if (require.main === module) {
    const args = process.argv.slice(2), fix = args.includes("--fix");
    if (args.some(a => a.startsWith("-") && a !== "--fix")) { console.error(USAGE); process.exit(2); }
    const root = path.join(__dirname, "..");
    const named = args.filter(a => a !== "--fix").map(a => path.relative(root, path.resolve(a)));
    let n = 0;
    for (const f of named.length ? named : sources(root)) {
        const p = path.join(root, f), src = fs.readFileSync(p, "utf8"), lang = langOf(f, src.slice(0, 80));
        if (!lang) continue;
        const found = comments(src, lang, f);
        if (!found.length) continue;
        n += found.length;
        if (fix) fs.writeFileSync(p, strip(src, lang, f));
        else for (const [b, e] of found) console.log(`${f}:${src.slice(0, b).split("\n").length}: ${src.slice(b, e).split("\n")[0].slice(0, 100)}`);
    }
    if (fix) console.log(`${n} removed`);
    process.exit(n && !fix ? 1 : 0);
}
