const COLORS = {
    dark: { keyword: "#c4a7f5", type: "#7fd1c7", string: "#a5d67b", number: "#f3b170", comment: "#8b93a1", name: "#82b8f5", tag: "#f08f9c", added: "#a5d67b", removed: "#f08f9c", head: "#f0cf7a" },
    light: { keyword: "#7436b8", type: "#0b7468", string: "#3f7313", number: "#a34f00", comment: "#6c7480", name: "#1f5fae", tag: "#b3263b", added: "#2f7313", removed: "#b3263b", head: "#7d5f00" }
};
const LONGEST = 20000;
const DQ = { o: "\"", c: "\"", esc: true }, SQ = { o: "'", c: "'", esc: true }, BT = { o: "`", c: "`", esc: true, multi: true };
const CB = { o: "/*", c: "*/", kind: "comment", multi: true };
const FN_C = /^\s*(?:[\w:<>,*&\[\]~]+\s+)+[*&]?([\w:~]+)\s*\([^;]*\)?\s*(?:const\s*)?(?:\{|$)/;
const REGEX = [[/\/(?:[^\/\\\[]|\\.|\[(?:[^\]\\]|\\.)*\])+\/[a-z]*/y, "string", /(?:^|[(,=:\[!&|?{};>]|\b(?:return|of|case))\s*$/]];
const LANGS = {
    text: { name: "", ext: "txt log text", files: "" },
    js: { name: "JavaScript", ext: "js mjs cjs jsx ts tsx mts cts", line: "//", extra: REGEX, block: ["/*", "*/"], parts: [CB, DQ, SQ, BT],
        words: "as async await break case catch class const continue debugger default delete do else enum export extends finally for from function get if implements import in instanceof interface let new of private protected public readonly return set static super switch this throw try type typeof var void while with yield",
        types: "any boolean false never null number object string true undefined unknown Infinity NaN", symbols: [/^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([\w$]+)/, /^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?(?:class|interface|enum)\s+([\w$]+)/, /^\s*(?:export\s+)?(?:const|let|var)\s+([\w$]+)\s*=\s*(?:async\s*)?(?:function|\([^)]*\)\s*=>|[\w$]+\s*=>)/, /^\s+(?:static\s+|async\s+|get\s+|set\s+)*(?!if|for|while|switch|catch|function|return)([\w$#]+)\s*\([^;]*\)\s*(?::\s*[^{]+)?\{/] },
    qml: { name: "QML", ext: "qml", like: "js", extra: REGEX, words: "alias component import pragma property readonly required signal function on return if else for while const let var new switch case break default", types: "bool color date double font int list point real rect size string url var void true false null undefined parent",
        symbols: [/^\s*(?:component\s+)?([A-Z][\w.]*)\s*\{/, /^\s*function\s+([\w$]+)/, /^\s*(?:default\s+|required\s+|readonly\s+)*property\s+[\w<>.]+\s+(\w+)/] },
    py: { name: "Python", ext: "py pyw pyi", files: "SConstruct", line: "#", parts: [{ o: "\"\"\"", c: "\"\"\"", multi: true, esc: true }, { o: "'''", c: "'''", multi: true, esc: true }, DQ, SQ],
        words: "and as assert async await break class continue def del elif else except finally for from global if import in is lambda match nonlocal not or pass raise return try while with yield", types: "None True False bool bytes dict float int list object self set str tuple", symbols: [/^\s*(?:async\s+)?def\s+(\w+)/, /^\s*class\s+(\w+)/] },
    sh: { name: "Shell", ext: "sh bash zsh fish ksh", files: "PKGBUILD .bashrc .zshrc .profile .bash_profile", line: "#", lineAt: /(?:^|[\s;(])#/y, parts: [{ o: "\"", c: "\"", esc: true, multi: true }, { o: "'", c: "'", multi: true }],
        words: "begin break case continue do done elif else end esac eval exec exit export fi for function if in local readonly return select set shift source switch then trap unset until while", types: "true false alias cd command declare echo printf read test", extra: [[/\$(?:\{[^}]*\}|\w+|[@#?$!*-])/y, "name"]], symbols: [/^\s*(?:function\s+)?([\w:-]+)\s*\(\)/, /^\s*function\s+([\w:-]+)/] },
    c: { name: "C / C++", ext: "c h cc cpp cxx hpp hh hxx ino", line: "//", block: ["/*", "*/"], parts: [CB, DQ, SQ],
        words: "alignas auto break case catch class const constexpr continue default delete do else enum explicit extern final for friend goto if inline mutable namespace new noexcept operator override private protected public register return sizeof static struct switch template this throw try typedef typename union using virtual volatile while",
        types: "NULL bool char double false float int int16_t int32_t int64_t int8_t long nullptr short signed size_t true uint16_t uint32_t uint64_t uint8_t unsigned void wchar_t", extra: [[/#\s*\w+/y, "head"]], symbols: [/^\s*(?:typedef\s+)?(?:class|struct|enum|union|namespace)\s+(\w+)[^;]*$/, FN_C] },
    cs: { name: "C#", ext: "cs csx", line: "//", block: ["/*", "*/"], parts: [CB, { o: "@\"", c: "\"", multi: true }, DQ, SQ],
        words: "abstract as async await base break case catch checked class const continue default delegate do else enum event explicit extern finally fixed for foreach get goto if implicit in init interface internal is lock namespace new operator out override params partial private protected public readonly record ref return sealed set sizeof stackalloc static struct switch this throw try typeof unchecked unsafe using value var virtual volatile when where while yield",
        types: "bool byte char decimal double dynamic false float int long null object sbyte short string true uint ulong ushort void", symbols: [/^\s*(?:[\w\[\]]+\s+)*(?:class|struct|interface|enum|record|namespace)\s+([\w.]+)/, /^\s*(?:(?:public|private|protected|internal|static|virtual|override|async|sealed|abstract|partial|extern)\s+)+[\w<>\[\],.?]+\s+(\w+)\s*(?:<[^>]*>)?\s*\(/] },
    java: { name: "Java / Kotlin", ext: "java kt kts groovy gradle scala", line: "//", block: ["/*", "*/"], parts: [CB, { o: "\"\"\"", c: "\"\"\"", multi: true }, DQ, SQ],
        words: "abstract as assert break by case catch class companion const continue data def default do else enum extends final finally for fun if implements import in instanceof interface internal is lateinit native new object open operator out override package private protected public return sealed static super suspend switch synchronized this throw throws trait transient try typealias val var volatile when where while with yield",
        types: "Any Boolean Double Float Int List Long Map Object Set String Unit boolean byte char double false float int long null short true void", symbols: [/^\s*(?:[\w@]+\s+)*(?:class|interface|enum|object|trait|record)\s+(\w+)/, /^\s*(?:[\w@]+\s+)*fun\s+(?:<[^>]*>\s*)?([\w.]+)/, /^\s*(?:(?:public|private|protected|static|final|abstract|synchronized)\s+)+[\w<>\[\],.?]+\s+(\w+)\s*\(/] },
    go: { name: "Go", ext: "go", line: "//", block: ["/*", "*/"], parts: [CB, DQ, SQ, { o: "`", c: "`", multi: true }], words: "break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var",
        types: "any bool byte complex128 error false float32 float64 int int16 int32 int64 int8 iota nil rune string true uint uint16 uint32 uint64 uint8 uintptr append cap close copy delete len make new panic print println recover", symbols: [/^func\s+(?:\([^)]*\)\s*)?(\w+)/, /^type\s+(\w+)/] },
    rs: { name: "Rust", ext: "rs", line: "//", block: ["/*", "*/"], parts: [CB, DQ], words: "as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move mut pub ref return self static struct super trait type union unsafe use where while",
        types: "Box Err None Ok Option Result Self Some String Vec bool char f32 f64 false i128 i16 i32 i64 i8 isize str true u128 u16 u32 u64 u8 usize", extra: [[/'(?:\\.[^']*|[^\\'])'/y, "string"], [/#!?\[[^\]]*\]/y, "head"], [/\b\w+!(?=[\s({\[])/y, "name"]], symbols: [/^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+|const\s+|unsafe\s+|extern\s+(?:"[^"]*"\s+)?)*fn\s+(\w+)/, /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:struct|enum|trait|mod|type|union)\s+(\w+)/, /^\s*impl(?:<[^>]*>)?\s+([^{]+?)\s*\{/] },
    php: { name: "PHP", ext: "php phtml", line: "//", block: ["/*", "*/"], parts: [CB, DQ, SQ], words: "abstract and as break case catch class clone const continue declare default do echo else elseif empty extends final finally fn for foreach function global if implements include include_once instanceof interface isset match namespace new or print private protected public readonly require require_once return static switch throw trait try unset use var while yield",
        types: "array bool false float int mixed null object self string true void", extra: [[/\$\w+/y, "name"], [/#.*/y, "comment"], [/<\?(?:php|=)?|\?>/y, "head"]], symbols: [/^\s*(?:\w+\s+)*function\s+&?(\w+)/, /^\s*(?:\w+\s+)*(?:class|interface|trait|enum)\s+(\w+)/] },
    rb: { name: "Ruby", ext: "rb rake gemspec", files: "Gemfile Rakefile", line: "#", parts: [DQ, SQ], words: "alias and begin break case class def defined do else elsif end ensure for if in module next not or redo rescue retry return super then undef unless until when while yield require attr_accessor attr_reader", types: "false nil self true puts", extra: [[/:[a-z_]\w*/y, "number"], [/@{1,2}\w+/y, "name"]], symbols: [/^\s*def\s+([\w.?!=]+)/, /^\s*(?:class|module)\s+([\w:]+)/] },
    lua: { name: "Lua", ext: "lua", line: "--", block: ["--[[", "]]"], parts: [{ o: "--[[", c: "]]", kind: "comment", multi: true }, { o: "[[", c: "]]", multi: true }, DQ, SQ], words: "and break do else elseif end for function goto if in local not or repeat return then until while", types: "false nil true self", symbols: [/^\s*(?:local\s+)?function\s+([\w.:]+)/] },
    sql: { name: "SQL", ext: "sql", line: "--", block: ["/*", "*/"], parts: [CB, { o: "'", c: "'", multi: true }, DQ], loose: true, words: "add all alter and any as asc begin between by case check column commit constraint create cross database default delete desc distinct drop else end exists foreign from full function group having if in index inner insert into is join key left like limit not null offset on or order outer primary procedure references return returns right rollback select set table then top transaction trigger truncate union unique update use values view when where with",
        types: "bigint bit blob boolean char date datetime decimal double float int integer json numeric nvarchar real serial smallint text time timestamp uuid varchar", symbols: [/^\s*create\s+(?:or\s+\w+\s+)?(?:table|view|procedure|proc|function|trigger|index)\s+(?:if\s+not\s+exists\s+)?([\w.\[\]"`]+)/i] },
    css: { name: "CSS", ext: "css scss less", block: ["/*", "*/"], parts: [CB, DQ, SQ], words: "", types: "auto none inherit initial unset important", extra: [[/\/\/.*/y, "comment"], [/#[0-9a-fA-F]{3,8}\b/y, "number"], [/@[\w-]+/y, "keyword"], [/[.#][A-Za-z_][\w-]*(?=[^;]*[{,]|\s*$)/y, "tag"], [/--?[\w-]+(?=\s*:)|[a-z][\w-]*(?=\s*:\s)/y, "name"]], symbols: [/^([^\s@{}][^{}]*?)\s*[{,]\s*$/] },
    html: { name: "HTML / XML", ext: "html htm xml svg xhtml vue xaml axaml csproj props targets plist ui rss", block: ["<!--", "-->"], parts: [{ o: "<!--", c: "-->", kind: "comment", multi: true }, { o: "<![CDATA[", c: "]]>", multi: true }], words: "", types: "", prose: true,
        extra: [[/<[\/?!]?[\w:.-]+|\/?\??>/y, "tag"], [/[\w:@#.-]+(?=\s*=\s*["'])/y, "name"], [/=\s*(?:"[^"]*"|'[^']*')/y, "string"], [/&[\w#]+;/y, "number"]], symbols: [/<(?:h[1-6]|section|template|script|style)\b[^>]*>([^<]*)/i, /\bid\s*=\s*"([^"]+)"/] },
    json: { name: "JSON", ext: "json jsonc json5 webmanifest ipynb", line: "//", parts: [CB], words: "", types: "true false null", extra: [[/"(?:[^"\\]|\\.)*"(?=\s*:)/y, "name"], [/"(?:[^"\\]|\\.)*"?/y, "string"]], symbols: [/^\s{0,4}"([^"]+)"\s*:/] },
    yaml: { name: "YAML", ext: "yaml yml", line: "#", lineAt: /(?:^|\s)#/y, parts: [DQ, SQ], words: "", types: "true false null yes no on off", extra: [[/[\w./"'-]+(?=\s*:(?:\s|$))/y, "name"], [/[&*][\w-]+/y, "tag"], [/^(?:---|\.\.\.)$/y, "head"]], symbols: [/^([\w./-]+)\s*:/, /^ {2}([\w./-]+)\s*:/] },
    ini: { name: "TOML / INI", ext: "toml ini cfg conf desktop service timer socket target mount properties env editorconfig lock", files: ".gitconfig .env .npmrc", line: "#", lineAt: /^\s*[;]|(?:^|\s)#/y, parts: [{ o: "\"\"\"", c: "\"\"\"", multi: true }, DQ, SQ], words: "", types: "true false", extra: [[/^\s*\[.*\]/y, "head"], [/^\s*[\w.\-"\[\]@]+(?=\s*=)/y, "name"]], symbols: [/^\s*\[+([^\]]+)\]/] },
    kdl: { name: "KDL", ext: "kdl", line: "//", block: ["/*", "*/"], parts: [CB, DQ], words: "", types: "true false null", extra: [[/^\s*[\w-]+/y, "name"]], symbols: [/^([\w-]+[^{]*?)\s*\{/] },
    md: { name: "Markdown", ext: "md markdown mkd", block: ["<!--", "-->"], parts: [{ o: "<!--", c: "-->", kind: "comment", multi: true }, { o: "```", c: "```", multi: true }], words: "", types: "", prose: true,
        extra: [[/^#{1,6}\s.*/y, "head"], [/^\s*(?:[-*+]|\d+\.)\s(?:\[[ xX]\])?/y, "tag"], [/^\s*>.*/y, "comment"], [/`[^`]+`/y, "string"], [/\*\*[^*]+\*\*|__[^_]+__/y, "keyword"], [/!?\[[^\]]*\]\([^)]*\)|https?:\/\/[^\s)>]+/y, "name"]], symbols: [/^#{1,6}\s+(.*)/] },
    diff: { name: "Diff", ext: "diff patch", parts: [], words: "", types: "", prose: true, extra: [[/^(?:\+\+\+|---|diff |index ).*/y, "head"], [/^@@.*/y, "keyword"], [/^\+.*/y, "added"], [/^-.*/y, "removed"]], symbols: [/^\+\+\+ (?:b\/)?(.*)/] },
    make: { name: "Makefile", ext: "mk mak", files: "Makefile makefile GNUmakefile Dockerfile Containerfile CMakeLists.txt justfile", line: "#", parts: [DQ, SQ], words: "FROM RUN CMD COPY ADD ENV ARG WORKDIR EXPOSE ENTRYPOINT USER VOLUME LABEL SHELL if endif else ifeq ifneq ifdef include define endef function endfunction foreach endforeach set", types: "ON OFF TRUE FALSE", extra: [[/\$[({][^)}]*[)}]|\$[@<^*?]/y, "name"], [/^[\w./%-]+(?=\s*:(?!=))/y, "tag"]], symbols: [/^([\w./%-]+)\s*:(?!=)/] },
    ps: { name: "PowerShell / Batch", ext: "ps1 psm1 psd1 bat cmd", line: "#", block: ["<#", "#>"], parts: [{ o: "<#", c: "#>", kind: "comment", multi: true }, { o: "\"", c: "\"", multi: true }, SQ], loose: true, words: "begin break call catch continue do echo else elseif end exit filter finally for foreach function goto if in param process return set setlocal switch throw trap try until while", types: "true false null not and or eq ne", extra: [[/^\s*(?:rem\b|::).*/iy, "comment"], [/\$[\w:]+|%[^%\s]+%/y, "name"], [/^\s*:\w+/y, "tag"]], symbols: [/^\s*function\s+([\w:-]+)/i, /^\s*:(\w+)/] },
    swift: { name: "Swift / Dart", ext: "swift dart", line: "//", block: ["/*", "*/"], parts: [CB, { o: "\"\"\"", c: "\"\"\"", multi: true }, DQ, SQ], words: "actor as async await break case catch class continue default defer deinit do dynamic else enum extends extension factory fallthrough final for func get guard if implements import in init inout is late let mixin mutating new nil override private protocol public required return self set static struct super switch this throw throws try typealias var where while with yield", types: "Any Bool Double Float Int List Map String Void bool double dynamic false int null num true void", symbols: [/^\s*(?:\w+\s+)*func\s+(\w+)/, /^\s*(?:\w+\s+)*(?:class|struct|enum|protocol|extension|mixin|actor)\s+(\w+)/, FN_C] }
};
for (const k in LANGS) {
    const l = LANGS[k], base = l.like ? LANGS[l.like] : null;
    if (base) for (const p of ["line", "block", "parts"]) l[p] = l[p] || base[p];
    l.id = k;
    const low = w => l.loose ? w.toLowerCase() : w;
    l.set = {};
    for (const w of (l.types || "").split(" ")) if (w) l.set[low(w)] = "type";
    for (const w of (l.words || "").split(" ")) if (w) l.set[low(w)] = "keyword";
}

function byName(path, firstLine) {
    const name = String(path || "").split("/").pop(), ext = /\.([^.]+)$/.exec(name);
    for (const k in LANGS) if ((LANGS[k].files || "").split(" ").indexOf(name) >= 0 && name) return k;
    if (ext) for (const k in LANGS) if (LANGS[k].ext.split(" ").indexOf(ext[1].toLowerCase()) >= 0) return k;
    const bang = /^#!.*?\b(bash|zsh|fish|sh|python|node|ruby|lua|php)/.exec(firstLine || "");
    if (bang) return { python: "py", node: "js", ruby: "rb", lua: "lua", php: "php" }[bang[1]] || "sh";
    return /^<\?xml\b/.test(firstLine || "") ? "html" : "text";
}
function list() { return Object.keys(LANGS).filter(k => k !== "text").map(k => ({ id: k, name: LANGS[k].name })).sort((a, b) => a.name.localeCompare(b.name)); }

function _until(line, i, part) {
    for (let j = i; j < line.length; j++) {
        if (part.esc && line[j] === "\\") { j++; continue; }
        if (line.startsWith(part.c, j)) return j + part.c.length;
    }
    return -1;
}
const NUMBER = /(?:0[xX][\da-fA-F_]+|0[bB][01_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?)\w*/y;
const HERE = /<<-?\s*(["']?)([A-Za-z_]\w*)\1/y;
const WORD = /[A-Za-z_$\u00c0-\u1eff][\w$\u00c0-\u1eff]*/y;
function tokens(id, line, state) {
    const lang = LANGS[id] || LANGS.text, out = [];
    if (!lang.parts) return { list: out, state: 0 };
    const n = Math.min(line.length, LONGEST);
    let i = 0, after = 0;
    const add = (from, to, kind) => { if (to > from) out.push({ s: from, e: to, k: kind }); };
    if (typeof state === "string") {
        const done = line.trim() === state;
        add(0, line.length, done ? "head" : "string");
        return { list: out, state: done ? 0 : state };
    }
    if (state) {
        const part = lang.parts[state - 1], z = _until(line, 0, part);
        if (z < 0) { add(0, line.length, part.kind || "string"); return { list: out, state }; }
        add(0, z, part.kind || "string");
        i = z;
    }
    scan: while (i < n) {
        const ch = line[i];
        if (ch === " " && !(i === 0 && lang.extra) || ch === "\t" && i > 0) { i++; continue; }
        for (let p = 0; p < lang.parts.length; p++) {
            const part = lang.parts[p];
            if (!line.startsWith(part.o, i)) continue;
            const z = _until(line, i + part.o.length, part);
            if (z < 0 && part.multi) { add(i, line.length, part.kind || "string"); return { list: out, state: p + 1 }; }
            if (z < 0 && lang.prose) break;
            add(i, z < 0 ? line.length : z, part.kind || "string");
            i = z < 0 ? line.length : z;
            continue scan;
        }
        if (lang.lineAt) {
            lang.lineAt.lastIndex = Math.max(0, i - 1);
            const m = lang.lineAt.exec(line);
            if (m && m.index + m[0].length - 1 === i) { add(i, line.length, "comment"); break; }
        } else if (lang.line && line.startsWith(lang.line, i)) { add(i, line.length, "comment"); break; }
        for (const e of lang.extra || []) {
            if (e[2] && !(ch === "/" && e[2].test(line.slice(Math.max(0, i - 20), i)))) continue;
            e[0].lastIndex = i;
            const m = e[0].exec(line);
            if (m && m[0]) { add(i, i + m[0].length, e[1]); i += m[0].length; continue scan; }
        }
        if (lang.id === "sh" && ch === "<") {
            HERE.lastIndex = i;
            const m = HERE.exec(line);
            if (m) { add(i, i + m[0].length, "head"); after = m[2]; i += m[0].length; continue; }
        }
        if (lang.prose) { i++; continue; }
        NUMBER.lastIndex = i;
        const num = ch >= "0" && ch <= "9" && NUMBER.exec(line);
        if (num) { add(i, i + num[0].length, "number"); i += num[0].length; continue; }
        WORD.lastIndex = i;
        const word = WORD.exec(line);
        if (!word) { i++; continue; }
        const w = word[0], z = i + w.length, key = lang.loose ? w.toLowerCase() : w;
        if (Object.prototype.hasOwnProperty.call(lang.set, key)) add(i, z, lang.set[key]);
        else if (line[z] === "(") add(i, z, "name");
        i = z;
    }
    return { list: out, state: after };
}

const REACH = 3000;
function States(id) { return { id, at: [0] }; }
function stateAt(cache, lines, l) {
    if (l < cache.at.length) return cache.at[l];
    if (l - cache.at.length > REACH) {
        let s = 0;
        for (let i = Math.max(0, l - 200); i < l; i++) s = tokens(cache.id, lines[i], s).state;
        return s;
    }
    for (let i = cache.at.length; i <= l; i++) cache.at.push(tokens(cache.id, lines[i - 1], cache.at[i - 1]).state);
    return cache.at[l];
}
function forget(cache, l) { if (cache.at.length > l + 1) cache.at.length = Math.max(1, l + 1); }

function symbols(id, lines, max) {
    const lang = LANGS[id], out = [];
    if (!lang || !lang.symbols) return out;
    const cache = States(id);
    let state = 0;
    for (let l = 0; l < lines.length && l < 100000 && out.length < (max || 2000); l++) {
        const line = lines[l];
        if (!state && line.length < 1000) for (const re of lang.symbols) {
            const m = re.exec(line);
            if (!m || !m[1]) continue;
            out.push({ l, name: m[1].trim(), depth: id === "md" ? /^#+/.exec(line)[0].length - 1 : Math.min(4, Math.floor(/^\s*/.exec(line)[0].replace(/\t/g, "    ").length / 4)) });
            break;
        }
        if (lang.parts.length) state = tokens(cache.id, line, state).state;
    }
    return out;
}
function words(id, lines, l, prefix, max) {
    const low = prefix.toLowerCase(), found = {}, out = [];
    const take = (w, far) => { if (w.length > prefix.length && w.toLowerCase().indexOf(low) === 0 && w !== prefix && (found[w] === undefined || far < found[w])) found[w] = far; };
    for (let d = 0; d < 2000; d++) {
        for (const at of d ? [l - d, l + d] : [l]) {
            if (at < 0 || at >= lines.length || lines[at].length > 2000) continue;
            for (const w of lines[at].match(/[A-Za-z_$\u00c0-\u1eff][\w$\u00c0-\u1eff]*/g) || []) take(w, d);
        }
    }
    const lang = LANGS[id];
    if (lang) for (const w of ((lang.words || "") + " " + (lang.types || "")).split(" ")) take(w, 500);
    for (const w in found) out.push(w);
    return out.sort((a, b) => (b.indexOf(prefix) === 0) - (a.indexOf(prefix) === 0) || found[a] - found[b] || (a < b ? -1 : 1)).slice(0, max || 10);
}
function prefixAt(line, c) { const m = /[A-Za-z_$\u00c0-\u1eff][\w$\u00c0-\u1eff]*$/.exec(line.slice(Math.max(0, c - 80), c)); return m ? m[0] : ""; }

function _safe(t) { return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/ /g, "\u00a0"); }
function html(text, c, list, colors) {
    let out = "", i = 0;
    for (const t of list) {
        const s = Math.max(0, t.s - c), e = Math.min(text.length, t.e - c);
        if (e <= i || s >= text.length || !colors[t.k]) continue;
        if (s > i) out += _safe(text.slice(i, s));
        out += "<font color=\"" + colors[t.k] + "\">" + _safe(text.slice(Math.max(i, s), e)) + "</font>";
        i = e;
    }
    return out + _safe(text.slice(i));
}

if (typeof module !== "undefined")
    module.exports = { COLORS, LANGS, byName, list, tokens, States, stateAt, forget, symbols, words, prefixAt, html };
