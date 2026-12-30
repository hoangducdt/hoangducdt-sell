const COLORS = {
    dark: { keyword: "#c4a7f5", type: "#7fd1c7", string: "#a5d67b", number: "#f3b170", comment: "#8b93a1", name: "#82b8f5", tag: "#f08f9c", added: "#a5d67b", removed: "#f08f9c", head: "#f0cf7a" },
    light: { keyword: "#7436b8", type: "#0b7468", string: "#3f7313", number: "#a34f00", comment: "#6c7480", name: "#1f5fae", tag: "#b3263b", added: "#2f7313", removed: "#b3263b", head: "#7d5f00" }
};
const LONGEST = 20000;
const DQ = { o: "\"", c: "\"", esc: true }, SQ = { o: "'", c: "'", esc: true }, BT = { o: "`", c: "`", esc: true, multi: true };
const CB = { o: "/*", c: "*/", kind: "comment", multi: true };
const FN_C = /^\s*(?:[\w:<>,*&[\]~]+\s+)+[*&]?([\w:~]+)\s*\([^;]*\)?\s*(?:const\s*)?(?:\{|$)/;
const REGEX = [[/\/(?:[^/\\[]|\\.|\[(?:[^\]\\]|\\.)*\])+\/[a-z]*/y, "string", /(?:^|[(,=:[!&|?{};>]|\b(?:return|of|case))\s*$/]];
const LANGS = {
    text: { name: "", ext: "txt text", files: "" },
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
        types: "bool byte char decimal double dynamic false float int long null object sbyte short string true uint ulong ushort void", symbols: [/^\s*(?:[\w[\]]+\s+)*(?:class|struct|interface|enum|record|namespace)\s+([\w.]+)/, /^\s*(?:(?:public|private|protected|internal|static|virtual|override|async|sealed|abstract|partial|extern)\s+)+[\w<>[\],.?]+\s+(\w+)\s*(?:<[^>]*>)?\s*\(/] },
    java: { name: "Java / Kotlin", ext: "java kt kts groovy gradle scala", line: "//", block: ["/*", "*/"], parts: [CB, { o: "\"\"\"", c: "\"\"\"", multi: true }, DQ, SQ],
        words: "abstract as assert break by case catch class companion const continue data def default do else enum extends final finally for fun if implements import in instanceof interface internal is lateinit native new object open operator out override package private protected public return sealed static super suspend switch synchronized this throw throws trait transient try typealias val var volatile when where while with yield",
        types: "Any Boolean Double Float Int List Long Map Object Set String Unit boolean byte char double false float int long null short true void", symbols: [/^\s*(?:[\w@]+\s+)*(?:class|interface|enum|object|trait|record)\s+(\w+)/, /^\s*(?:[\w@]+\s+)*fun\s+(?:<[^>]*>\s*)?([\w.]+)/, /^\s*(?:(?:public|private|protected|static|final|abstract|synchronized)\s+)+[\w<>[\],.?]+\s+(\w+)\s*\(/] },
    go: { name: "Go", ext: "go", line: "//", block: ["/*", "*/"], parts: [CB, DQ, SQ, { o: "`", c: "`", multi: true }], words: "break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var",
        types: "any bool byte complex128 error false float32 float64 int int16 int32 int64 int8 iota nil rune string true uint uint16 uint32 uint64 uint8 uintptr append cap close copy delete len make new panic print println recover", symbols: [/^func\s+(?:\([^)]*\)\s*)?(\w+)/, /^type\s+(\w+)/] },
    rs: { name: "Rust", ext: "rs", line: "//", block: ["/*", "*/"], parts: [CB, DQ], words: "as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move mut pub ref return self static struct super trait type union unsafe use where while",
        types: "Box Err None Ok Option Result Self Some String Vec bool char f32 f64 false i128 i16 i32 i64 i8 isize str true u128 u16 u32 u64 u8 usize", extra: [[/'(?:\\.[^']*|[^\\'])'/y, "string"], [/#!?\[[^\]]*\]/y, "head"], [/\b\w+!(?=[\s({[])/y, "name"]], symbols: [/^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+|const\s+|unsafe\s+|extern\s+(?:"[^"]*"\s+)?)*fn\s+(\w+)/, /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:struct|enum|trait|mod|type|union)\s+(\w+)/, /^\s*impl(?:<[^>]*>)?\s+([^{]+?)\s*\{/] },
    php: { name: "PHP", ext: "php phtml", line: "//", block: ["/*", "*/"], parts: [CB, DQ, SQ], words: "abstract and as break case catch class clone const continue declare default do echo else elseif empty extends final finally fn for foreach function global if implements include include_once instanceof interface isset match namespace new or print private protected public readonly require require_once return static switch throw trait try unset use var while yield",
        types: "array bool false float int mixed null object self string true void", extra: [[/\$\w+/y, "name"], [/#.*/y, "comment"], [/<\?(?:php|=)?|\?>/y, "head"]], symbols: [/^\s*(?:\w+\s+)*function\s+&?(\w+)/, /^\s*(?:\w+\s+)*(?:class|interface|trait|enum)\s+(\w+)/] },
    rb: { name: "Ruby", ext: "rb rake gemspec", files: "Gemfile Rakefile", line: "#", parts: [DQ, SQ], words: "alias and begin break case class def defined do else elsif end ensure for if in module next not or redo rescue retry return super then undef unless until when while yield require attr_accessor attr_reader", types: "false nil self true puts", extra: [[/:[a-z_]\w*/y, "number"], [/@{1,2}\w+/y, "name"]], symbols: [/^\s*def\s+([\w.?!=]+)/, /^\s*(?:class|module)\s+([\w:]+)/] },
    lua: { name: "Lua", ext: "lua", line: "--", block: ["--[[", "]]"], parts: [{ o: "--[[", c: "]]", kind: "comment", multi: true }, { o: "[[", c: "]]", multi: true }, DQ, SQ], words: "and break do else elseif end for function goto if in local not or repeat return then until while", types: "false nil true self", symbols: [/^\s*(?:local\s+)?function\s+([\w.:]+)/] },
    sql: { name: "SQL", ext: "sql", line: "--", block: ["/*", "*/"], parts: [CB, { o: "'", c: "'", multi: true }, DQ], loose: true, words: "add all alter and any as asc begin between by case check column commit constraint create cross database default delete desc distinct drop else end exists foreign from full function group having if in index inner insert into is join key left like limit not null offset on or order outer primary procedure references return returns right rollback select set table then top transaction trigger truncate union unique update use values view when where with",
        types: "bigint bit blob boolean char date datetime decimal double float int integer json numeric nvarchar real serial smallint text time timestamp uuid varchar", symbols: [/^\s*create\s+(?:or\s+\w+\s+)?(?:table|view|procedure|proc|function|trigger|index)\s+(?:if\s+not\s+exists\s+)?([\w.[\]"`]+)/i] },
    css: { name: "CSS", ext: "css scss less", block: ["/*", "*/"], parts: [CB, DQ, SQ], words: "", types: "auto none inherit initial unset important", extra: [[/\/\/.*/y, "comment"], [/#[0-9a-fA-F]{3,8}\b/y, "number"], [/@[\w-]+/y, "keyword"], [/[.#][A-Za-z_][\w-]*(?=[^;]*[{,]|\s*$)/y, "tag"], [/--?[\w-]+(?=\s*:)|[a-z][\w-]*(?=\s*:\s)/y, "name"]], symbols: [/^([^\s@{}][^{}]*?)\s*[{,]\s*$/] },
    html: { name: "HTML / XML", ext: "html htm xml svg xhtml vue xaml axaml csproj props targets plist ui rss", block: ["<!--", "-->"], parts: [{ o: "<!--", c: "-->", kind: "comment", multi: true }, { o: "<![CDATA[", c: "]]>", multi: true }], words: "", types: "", prose: true,
        extra: [[/<[/?!]?[\w:.-]+|\/?\??>/y, "tag"], [/[\w:@#.-]+(?=\s*=\s*["'])/y, "name"], [/=\s*(?:"[^"]*"|'[^']*')/y, "string"], [/&[\w#]+;/y, "number"]], symbols: [/<(?:h[1-6]|section|template|script|style)\b[^>]*>([^<]*)/i, /\bid\s*=\s*"([^"]+)"/] },
    json: { name: "JSON", ext: "json jsonc json5 webmanifest ipynb", line: "//", parts: [CB], words: "", types: "true false null", extra: [[/"(?:[^"\\]|\\.)*"(?=\s*:)/y, "name"], [/"(?:[^"\\]|\\.)*"?/y, "string"]], symbols: [/^\s{0,4}"([^"]+)"\s*:/] },
    yaml: { name: "YAML", ext: "yaml yml", line: "#", lineAt: /(?:^|\s)#/y, parts: [DQ, SQ], words: "", types: "true false null yes no on off", extra: [[/[\w./"'-]+(?=\s*:(?:\s|$))/y, "name"], [/[&*][\w-]+/y, "tag"], [/^(?:---|\.\.\.)$/y, "head"]], symbols: [/^([\w./-]+)\s*:/, /^ {2}([\w./-]+)\s*:/] },
    ini: { name: "TOML / INI", ext: "toml ini cfg conf desktop service timer socket target mount properties env editorconfig lock", files: ".gitconfig .env .npmrc", line: "#", lineAt: /^\s*[;]|(?:^|\s)#/y, parts: [{ o: "\"\"\"", c: "\"\"\"", multi: true }, DQ, SQ], words: "", types: "true false", extra: [[/^\s*\[.*\]/y, "head"], [/^\s*[\w.\-"[\]@]+(?=\s*=)/y, "name"]], symbols: [/^\s*\[+([^\]]+)\]/] },
    kdl: { name: "KDL", ext: "kdl", line: "//", block: ["/*", "*/"], parts: [CB, DQ], words: "", types: "true false null", extra: [[/^\s*[\w-]+/y, "name"]], symbols: [/^([\w-]+[^{]*?)\s*\{/] },
    md: { name: "Markdown", ext: "md markdown mkd", block: ["<!--", "-->"], parts: [{ o: "<!--", c: "-->", kind: "comment", multi: true }, { o: "```", c: "```", multi: true }], words: "", types: "", prose: true,
        extra: [[/^#{1,6}\s.*/y, "head"], [/^\s*(?:[-*+]|\d+\.)\s(?:\[[ xX]\])?/y, "tag"], [/^\s*>.*/y, "comment"], [/`[^`]+`/y, "string"], [/\*\*[^*]+\*\*|__[^_]+__/y, "keyword"], [/!?\[[^\]]*\]\([^)]*\)|https?:\/\/[^\s)>]+/y, "name"]], symbols: [/^#{1,6}\s+(.*)/] },
    diff: { name: "Diff", ext: "diff patch", parts: [], words: "", types: "", prose: true, extra: [[/^(?:\+\+\+|---|diff |index ).*/y, "head"], [/^@@.*/y, "keyword"], [/^\+.*/y, "added"], [/^-.*/y, "removed"]], symbols: [/^\+\+\+ (?:b\/)?(.*)/] },
    make: { name: "Makefile", ext: "mk mak", files: "Makefile makefile GNUmakefile Dockerfile Containerfile CMakeLists.txt justfile", line: "#", parts: [DQ, SQ], words: "FROM RUN CMD COPY ADD ENV ARG WORKDIR EXPOSE ENTRYPOINT USER VOLUME LABEL SHELL if endif else ifeq ifneq ifdef include define endef function endfunction foreach endforeach set", types: "ON OFF TRUE FALSE", extra: [[/\$[({][^)}]*[)}]|\$[@<^*?]/y, "name"], [/^[\w./%-]+(?=\s*:(?!=))/y, "tag"]], symbols: [/^([\w./%-]+)\s*:(?!=)/] },
    ps: { name: "PowerShell / Batch", ext: "ps1 psm1 psd1 bat cmd", line: "#", block: ["<#", "#>"], parts: [{ o: "<#", c: "#>", kind: "comment", multi: true }, { o: "\"", c: "\"", multi: true }, SQ], loose: true, words: "begin break call catch continue do echo else elseif end exit filter finally for foreach function goto if in param process return set setlocal switch throw trap try until while", types: "true false null not and or eq ne", extra: [[/^\s*(?:rem\b|::).*/iy, "comment"], [/\$[\w:]+|%[^%\s]+%/y, "name"], [/^\s*:\w+/y, "tag"]], symbols: [/^\s*function\s+([\w:-]+)/i, /^\s*:(\w+)/] },
    swift: { name: "Swift / Dart", ext: "swift dart", line: "//", block: ["/*", "*/"], parts: [CB, { o: "\"\"\"", c: "\"\"\"", multi: true }, DQ, SQ], words: "actor as async await break case catch class continue default defer deinit do dynamic else enum extends extension factory fallthrough final for func get guard if implements import in init inout is late let mixin mutating new nil override private protocol public required return self set static struct super switch this throw throws try typealias var where while with yield", types: "Any Bool Double Float Int List Map String Void bool double dynamic false int null num true void", symbols: [/^\s*(?:\w+\s+)*func\s+(\w+)/, /^\s*(?:\w+\s+)*(?:class|struct|enum|protocol|extension|mixin|actor)\s+(\w+)/, FN_C] }
};
const PLAIN = [
    ["as", "ActionScript", "as", "", "//", "/* */", "\"'", "break case catch class const continue default do dynamic else extends final finally for function get if implements import in interface internal is namespace new override package private protected public return set static super switch throw try var while with", "Array Boolean Number Object String int uint void true false null this undefined"],
    ["ada", "Ada", "ada adb ads", "", "--", "", "\"", "abort abs accept access all and array at begin body case constant declare delay delta digits do else elsif end entry exception exit for function generic goto if in is limited loop mod new not null of or others out package pragma private procedure raise range record rem renames return reverse select separate subtype task terminate then type until use when while with xor", "Boolean Character Float Integer Natural Positive String True False", true],
    ["asm", "Assembly", "asm s nasm", "", ";", "", "\"'", "adc add and bsf bsr bt call cdq cld cli cmp cmps cpuid dec div hlt idiv imul in inc int iret ja jae jb jbe jc je jg jge jl jle jmp jna jnb jne jno jnz jz lea leave lods loop mov movs movsx movzx mul neg nop not or out pop popa popf push pusha pushf rcl rcr rep ret rol ror sal sar sbb scas shl shr stc std sti stos sub syscall sysenter test xadd xchg xor section global extern db dw dd dq equ times bits org resb resw resd resq", "al ah ax eax rax bl bh bx ebx rbx cl ch cx ecx rcx dl dh dx edx rdx si esi rsi di edi rdi sp esp rsp bp ebp rbp r8 r9 r10 r11 r12 r13 r14 r15 cs ds es fs gs ss byte word dword qword ptr", true],
    ["asn1", "ASN.1", "asn asn1 mib", "", "--", "", "\"", "BEGIN END DEFINITIONS IMPORTS EXPORTS FROM SEQUENCE SET CHOICE OF OPTIONAL DEFAULT ENUMERATED EXPLICIT IMPLICIT TAGS AUTOMATIC SIZE OBJECT IDENTIFIER MACRO", "BOOLEAN INTEGER BIT OCTET STRING NULL REAL TRUE FALSE"],
    ["au3", "AutoIt", "au3", "", ";", "#cs #ce", "\"'", "and byref case const continueloop default dim do else elseif endfunc endif endselect endswitch endwith exit exitloop for func global if in local next not or redim return select static step switch then to until wend while with", "true false null", true],
    ["avs", "AviSynth", "avs avsi", "", "#", "/* */", "\"", "function global return try catch import last loadplugin directshowsource avisource trim crop lanczosresize converttoyv12 converttorgb32", "true false clip int float string bool val", true],
    ["basic", "BASIC / FreeBASIC / PureBasic / BlitzBasic", "bas bi bb pb pbi", "", "'", "", "\"", "and as asm break byref byval call case close const continue data declare default defint dim do else elseif end endif endselect enum exit extern field for forever function global gosub goto if include input is let local loop mod module namespace new next not on open operator option or print private procedure protected public randomize read redim rem repeat resume return select shared static step sub swap then to type union until wend while with xor", "any boolean byte double false float integer long short single string true ubyte uinteger ulong ushort", true],
    ["vb", "Visual Basic", "vb vbs cls frm vba", "", "'", "", "\"", "addhandler addressof and andalso as byref byval call case catch class const continue declare default delegate dim directcast do each else elseif end endif enum erase error event exit explicit finally for friend function get gettype global gosub goto handles if implements imports in inherits interface is isnot let lib like loop me mod module mustinherit mustoverride mybase myclass namespace new next not nothing of on operator option optional or orelse overloads overridable overrides paramarray partial private property protected public raiseevent readonly redim rem removehandler resume return select set shadows shared static step stop structure sub synclock then throw to try trycast typeof until using wend when while with withevents writeonly xor", "boolean byte char date decimal double false integer long object sbyte short single string true uinteger ulong ushort variant", true],
    ["ml", "OCaml / Caml", "ml mli", "", "", "(* *)", "\"", "and as assert begin class constraint do done downto else end exception external for fun function functor if in include inherit initializer lazy let match method module mutable new object of open or private rec sig struct then to try type val virtual when while with", "array bool char exn false float int list option string true unit"],
    ["cobol", "COBOL", "cob cbl cpy", "", "*>", "", "\"'", "accept add call close compute configuration copy data delete display divide division else end end-if end-perform environment evaluate exit file go identification if initialize input input-output inspect into linkage merge move multiply not occurs open output perform pic picture procedure program program-id read record redefines replacing return rewrite run search section select set sort stop string subtract then thru times to until using value varying when with working-storage write", "zero zeros spaces high-values low-values", true],
    ["coffee", "CoffeeScript", "coffee litcoffee", "Cakefile", "#", "### ###", "\"'", "and break by catch class continue delete do else extends finally for if in instanceof is isnt loop new not of or own return super switch then throw try typeof unless until when while yield", "true false null undefined yes no on off this"],
    ["csound", "Csound", "orc sco csd", "", ";", "/* */", "\"", "instr endin opcode endop if then elseif else endif goto igoto kgoto while do od until sr kr ksmps nchnls 0dbfs", "a i k oscil linen out outs pluck"],
    ["d", "D", "d di", "", "//", "/* */", "\"'`", "abstract alias align asm assert auto body break case cast catch class const continue debug default delegate delete deprecated do else enum export extern final finally for foreach foreach_reverse function goto if immutable import in inout interface invariant is lazy mixin module new nothrow out override package pragma private protected public pure ref return scope shared static struct super switch synchronized template this throw try typeid typeof union unittest version while with", "bool byte char dchar double false float int long null real short string true ubyte uint ulong ushort void wchar"],
    ["erl", "Erlang", "erl hrl", "", "%", "", "\"'", "after and andalso band begin bnot bor bsl bsr bxor case catch cond div end fun if let not of or orelse receive rem try when xor module export import define record include behaviour spec type", "true false undefined ok error"],
    ["ex", "Elixir", "ex exs", "mix.lock", "#", "", "\"'", "after alias and case catch cond def defmacro defmodule defp defprotocol defstruct do else end fn for if import in not or quote raise receive require rescue try unless unquote use when with", "true false nil self"],
    ["forth", "Forth", "fth forth 4th fs", "", "\\", "( )", "", "begin until while repeat again if else then do loop +loop leave case of endof endcase create does> variable constant value to exit recurse", "dup drop swap over rot nip tuck emit cr type @ !", true],
    ["f90", "Fortran", "f f77 f90 f95 f03 f08 for ftn", "", "!", "", "\"'", "allocatable allocate assign associate block call case close common contains continue cycle data deallocate default dimension do else elseif elsewhere end enddo endif entry equivalence exit external format function go goto if implicit in include inout inquire intent interface intrinsic kind module namelist none nullify only open operator optional out parameter pause pointer print private procedure program public pure read recursive result return rewind save select stop subroutine target then to type use where while write", "character complex double integer logical precision real true false", true],
    ["gd", "GDScript", "gd", "", "#", "", "\"'", "and as assert await break breakpoint class class_name const continue elif else enum export extends for func if in is master match not onready or pass preload puppet remote return setget signal static super tool var while yield", "Array Color Dictionary Node String Vector2 Vector3 bool false float int null self true void"],
    ["hs", "Haskell", "hs lhs", "", "--", "{- -}", "\"", "as case class data default deriving do else family forall foreign hiding if import in infix infixl infixr instance let mdo module newtype of proc qualified rec then type where", "Bool Char Double Either False Float IO Int Integer Just Left Maybe Nothing Right String True"],
    ["inno", "Inno Setup", "iss isl", "", ";", "{ }", "\"'", "define include ifdef ifndef endif else begin end function procedure var if then for to do while repeat until case of", "true false AppName AppVersion DefaultDirName DefaultGroupName OutputBaseFilename Source DestDir Flags Filename Parameters Tasks Name Description", true],
    ["jl", "Julia", "jl", "", "#", "#= =#", "\"", "abstract baremodule begin break catch const continue do else elseif end export finally for function global if import in isa let local macro module mutable primitive quote return struct try type using where while", "Any Array Bool Char Dict Float32 Float64 Int Int32 Int64 Nothing String Tuple Vector false missing nothing true"],
    ["kix", "KiXtart", "kix", "", ";", "/* */", "\"'", "break call case cd cls color cookie1 copy debug del dim display do else endfunction endif endselect exit flushkb for each function get gets global go gosub goto if in include loop md move next password play quit rd redim return run select set setl setm settime shell sleep small step then to until use while", "true false", true],
    ["lisp", "Lisp / Scheme / Clojure", "lisp lsp el cl scm ss rkt clj cljs edn", ".emacs", ";", "", "\"", "and begin block case cond condition-case def defclass define define-syntax defmacro defmethod defn defpackage defparameter defstruct defun defvar delay do dolist dotimes flet fn go if labels lambda let let* letrec loop macrolet ns or progn quasiquote quote recur require return setf setq unless unwind-protect use when while", "nil t true false car cdr cons list map not null"],
    ["matlab", "MATLAB / Octave", "m matlab", "", "%", "%{ %}", "\"", "break case catch classdef continue else elseif end enumeration events for function global if methods otherwise parfor persistent properties return spmd switch try unwind_protect while", "Inf NaN eps false pi true zeros ones size length"],
    ["nim", "Nim", "nim nims nimble", "", "#", "#[ ]#", "\"", "addr and as asm bind block break case cast concept const continue converter defer discard distinct div do elif else end enum except export finally for from func if import in include interface is isnot iterator let macro method mixin mod nil not notin object of or out proc ptr raise ref return shl shr static template try tuple type using var when while xor yield", "bool char float float32 float64 int int16 int32 int64 int8 seq string true false uint uint8"],
    ["nix", "Nix", "nix", "", "#", "/* */", "\"", "assert else if in inherit let or rec then with", "true false null builtins import"],
    ["nsis", "NSIS", "nsi nsh", "", ";", "/* */", "\"'`", "Section SectionEnd SectionGroup SectionGroupEnd Function FunctionEnd Var Name OutFile InstallDir InstallDirRegKey Page UninstPage SetOutPath File WriteRegStr ReadRegStr DeleteRegKey WriteUninstaller Delete RMDir CreateDirectory CreateShortCut ExecWait Exec MessageBox Abort Call Goto IfFileExists StrCmp StrCpy Push Pop Return Quit !define !include !insertmacro !macro !macroend !ifdef !ifndef !endif !else", "true false MB_OK MB_YESNO IDYES IDNO HKLM HKCU"],
    ["objc", "Objective-C", "mm", "", "//", "/* */", "\"'", "auto break case const continue default do else enum extern for goto if in inline register return sizeof static struct switch typedef union volatile while @autoreleasepool @catch @class @dynamic @end @finally @implementation @import @interface @optional @private @property @protected @protocol @public @required @selector @synthesize @synchronized @throw @try", "BOOL NO NSArray NSDictionary NSInteger NSObject NSString NULL YES char double float id int long nil self short super unsigned void"],
    ["pas", "Pascal / Delphi", "pas pp dpr lpr dpk", "", "//", "{ }", "'", "and array as asm begin case class const constructor destructor div do downto else end except exports file finalization finally for function goto if implementation in inherited initialization inline interface is label library mod nil not object of or out packed private procedure program property protected public published raise record repeat resourcestring set shl shr then threadvar to try type unit until uses var virtual while with xor override", "boolean byte char double false integer int64 longint real result self shortint string true word", true],
    ["pl", "Perl", "pl pm t", "", "#", "", "\"'`", "and bless chomp chop cmp continue defined delete die do each else elsif eq eval exists exit for foreach ge given goto grep gt if join keys last le local lt map my ne next no not or our package pop print printf push qw redo ref require return reverse say scalar shift sort splice split sub sprintf unless unshift until use values wantarray warn when while xor", "STDERR STDIN STDOUT __END__ __FILE__ __LINE__ undef"],
    ["postscript", "PostScript", "ps eps", "", "%", "", "", "arc begin bind closepath copy curveto def dict dup end eoclip exch exec fill findfont for forall get grestore gsave if ifelse index initclip lineto load loop makefont moveto newpath pop put repeat restore rlineto rmoveto roll rotate save scale scalefont setcolor setfont setgray setlinewidth setrgbcolor show showpage stroke translate where", "true false null"],
    ["proto", "Protocol Buffers / Thrift", "proto thrift", "", "//", "/* */", "\"'", "syntax package import option message enum service rpc returns stream oneof map repeated optional required reserved extend extensions to namespace struct exception throws include typedef const", "bool bytes double fixed32 fixed64 float int32 int64 sint32 sint64 string uint32 uint64 true false void i16 i32 i64 list set"],
    ["r", "R", "r rprofile rmd", "", "#", "", "\"'`", "break else for function if in next repeat return while library require source", "FALSE Inf NA NULL NaN TRUE c data.frame list matrix vector factor"],
    ["raku", "Raku", "raku rakumod p6 pm6", "", "#", "", "\"'", "class constant default do does else elsif enum for gather given grammar has if is last loop make method module multi my next only orwith our proto regex repeat return role rule start sub submethod subset supply take token try unit unless until use when while with without", "Any Array Bool Hash Int Num Rat Str True False Nil self"],
    ["rebol", "REBOL", "reb rebol r3", "", ";", "", "\"", "all any break case catch comment do either else exit for foreach forever func function if loop make parse print probe reduce repeat return switch throw try until use while does", "none true false on off yes no", true],
    ["reg", "Registry", "reg", "", ";", "", "\"", "dword hex qword", "HKEY_LOCAL_MACHINE HKEY_CURRENT_USER HKEY_CLASSES_ROOT HKEY_USERS HKEY_CURRENT_CONFIG"],
    ["rc", "Resource file", "rc rc2", "", "//", "/* */", "\"", "ACCELERATORS BEGIN BITMAP CAPTION CHECKBOX COMBOBOX CONTROL CTEXT CURSOR DEFPUSHBUTTON DIALOG DIALOGEX EDITTEXT END EXSTYLE FONT GROUPBOX ICON LISTBOX LTEXT MENU MENUEX MENUITEM POPUP PUSHBUTTON RADIOBUTTON RCDATA RTEXT SEPARATOR STRINGTABLE STYLE VERSIONINFO LANGUAGE", "DISCARDABLE GRAYED CHECKED"],
    ["sas", "SAS", "sas", "", "", "/* */", "\"'", "array by class data datalines delete do drop else end format goto if in infile informat input keep label length libname merge model options out output proc put quit rename retain return run select set sql stop table then title to until update var when where while", "_n_ _null_", true],
    ["st", "Smalltalk", "st", "", "", "\" \"", "'", "self super thisContext ifTrue ifFalse whileTrue whileFalse do collect select detect inject timesRepeat", "true false nil"],
    ["spice", "Spice", "cir ckt sp spice", "", ";", "", "\"", "ac dc tran op model subckt ends end param include lib probe print plot temp ic nodeset options step", "pulse sin pwl exp", true],
    ["plc", "Structured Text", "scl iecst", "", "//", "(* *)", "'\"", "and array at begin by case constant do else elsif end_case end_for end_function end_function_block end_if end_program end_repeat end_struct end_type end_var end_while exit for function function_block if mod not of or program repeat retain return struct then to type until var var_global var_in_out var_input var_output var_temp while xor", "bool byte dint dword int lint lreal real sint string time true false udint uint usint word", true],
    ["tcl", "Tcl", "tcl tk", "", "#", "", "\"", "after append apply array break catch cd close concat continue default dict else elseif error eval exec exit expr file for foreach format global if incr info interp join lappend lindex list llength lrange lreplace lsort namespace open package proc puts read regexp regsub rename return set source split string subst switch then trace unset uplevel upvar variable vwait while", "true false"],
    ["v", "Verilog / SystemVerilog", "v vh sv svh", "", "//", "/* */", "\"", "always always_comb always_ff always_latch and assert assign automatic begin buf case casex casez class constraint default defparam disable else end endcase endclass endfunction endgenerate endinterface endmodule endpackage endtask enum for forever fork function generate genvar if import initial inout input interface join localparam module modport nand negedge nor not or output package parameter posedge repeat return struct task typedef unique virtual wait while xnor xor", "bit byte int integer logic real reg shortint signed supply0 supply1 time tri unsigned wire"],
    ["vhd", "VHDL", "vhd vhdl", "", "--", "/* */", "\"", "abs access after alias all and architecture array assert attribute begin block body buffer bus case component configuration constant disconnect downto else elsif end entity exit file for function generate generic group guarded if impure in inertial inout is label library linkage literal loop map mod nand new next nor not null of on open or others out package port postponed procedure process pure range record register reject rem report return rol ror select severity shared signal sla sll sra srl subtype then to transport type unaffected units until use variable wait when while with xnor xor", "bit bit_vector boolean integer natural positive real std_logic std_logic_vector string time true false unsigned signed", true],
    ["prolog", "Prolog", "pro prolog", "", "%", "/* */", "\"'", "class clauses constants constructors database domains facts goal implement end interface inherits open predicates properties is mod not fail repeat assert retract", "true false"],
    ["zig", "Zig", "zig zon", "", "//", "", "\"'", "align allowzero and anyframe anytype asm async await break callconv catch comptime const continue defer else enum errdefer error export extern fn for if inline linksection noalias nosuspend opaque or orelse packed pub resume return struct suspend switch test threadlocal try union unreachable usingnamespace var volatile while", "bool f32 f64 false i16 i32 i64 i8 isize null true type u16 u32 u64 u8 undefined usize void"]
];
const LATER = {
    tex: { name: "TeX / LaTeX", ext: "tex sty bib ltx dtx", line: "%", lineAt: /(?:^|[^\\])%/y, parts: [], words: "", types: "", prose: true, extra: [[/\\(?:begin|end|section|subsection|chapter|documentclass|usepackage)\b/y, "keyword"], [/\\(?:[A-Za-z@]+\*?|.)/y, "name"], [/\$[^$]*\$/y, "string"], [/[{}]/y, "tag"]], symbols: [/\\(?:part|chapter|(?:sub)*section)\*?\{([^}]*)/] },
    t2t: { name: "txt2tags", ext: "t2t", line: "%", lineAt: /^%/y, parts: [{ o: "```", c: "```", multi: true }], words: "", types: "", prose: true, extra: [[/^\s*=+.*=+/y, "head"], [/^\s*[-+:]\s/y, "tag"], [/\*\*[^*]+\*\*|\/\/[^/]+\/\/|__[^_]+__/y, "keyword"]], symbols: [/^\s*=+([^=]+)=+/] },
    ihex: { name: "Intel HEX / S-Record", ext: "hex ihex ihx srec s19 s28 s37 mot tek", parts: [], words: "", types: "", prose: true, extra: [[/^(?::[0-9A-Fa-f]{2}|S\d[0-9A-Fa-f]{2}|%[0-9A-Fa-f]{2})/y, "head"], [/[0-9A-Fa-f]{2}$/y, "number"]] },
    log: { name: "Log", ext: "log out err", parts: [], words: "", types: "", prose: true, extra: [[/\b(?:ERROR|FATAL|CRITICAL|error|fatal|failed|FAILED)\b/y, "removed"], [/\b(?:WARN|WARNING|warning)\b/y, "head"], [/\b(?:INFO|DEBUG|TRACE|OK|info|debug)\b/y, "added"], [/\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(?:[.,]\d+)?/y, "comment"], [/"[^"]*"/y, "string"], [/^\S+:\d+(?::\d+)?/y, "name"]] },
    cron: { name: "Crontab", ext: "tab cron", files: "crontab", line: "#", lineAt: /^\s*#/y, parts: [], words: "", types: "", prose: true, extra: [[/^\s*(?:@\w+|(?:[\d*,/A-Za-z-]+\s+){5})/y, "number"], [/^\w+=/y, "name"]] }
};
function _fromRow(r) {
    const block = r[5] ? r[5].split(" ") : null;
    const parts = Array.from(r[6] || "").map(q => ({ o: q, c: q, esc: true, multi: q === "`" }));
    return { name: r[1], ext: r[2], files: r[3], line: r[4], block, parts: (block ? [{ o: block[0], c: block[1], kind: "comment", multi: true }] : []).concat(parts), words: r[7], types: r[8], loose: !!r[9],
        symbols: [/^\s*(?:[\w@]+\s+)*(?:function|procedure|proc|sub|subroutine|def|defn|defun|define|func|fn|class|module|package|macro|struct|interface|section|task|entity|program)\b\s*[:("']*\s*([^\s(){};:"',]+)/i] };
}
for (const r of PLAIN) LANGS[r[0]] = _fromRow(r);
for (const k in LATER) LANGS[k] = LATER[k];
function _ready(k) {
    const l = LANGS[k], base = l.like ? LANGS[l.like] : null;
    if (base) for (const p of ["line", "block", "parts"]) l[p] = l[p] || base[p];
    l.id = k;
    const low = w => l.loose ? w.toLowerCase() : w;
    l.set = {};
    for (const w of (l.types || "").split(" ")) if (w) l.set[low(w)] = "type";
    for (const w of (l.words || "").split(" ")) if (w) l.set[low(w)] = "keyword";
}
for (const k in LANGS) _ready(k);
const OWN = [];
function learn(text) {
    let list = [];
    try { list = JSON.parse(text); } catch (e) { return -1; }
    if (!Array.isArray(list)) return -1;
    const word = x => typeof x === "string" ? x : Array.isArray(x) ? x.filter(y => typeof y === "string").join(" ") : "";
    let n = 0;
    for (const o of list) {
        if (!o || typeof o.name !== "string" || !o.name) continue;
        const id = "own:" + o.name, block = word(o.block).split(" ");
        LANGS[id] = _fromRow([id, o.name, word(o.ext).toLowerCase(), word(o.files), word(o.line), block.length === 2 ? block.join(" ") : "", word(o.quotes) || "\"'", word(o.words), word(o.types), o.ignoreCase === true]);
        _ready(id);
        if (OWN.indexOf(id) < 0) OWN.push(id);
        n++;
    }
    return n;
}
const SAMPLE = JSON.stringify([{ name: "Ví dụ", ext: "vidu", files: "", line: "#", block: "/* */", quotes: "\"'", words: "neu thi lap", types: "dung sai", ignoreCase: true }], null, 2) + "\n";

function byName(path, firstLine) {
    const name = String(path || "").split("/").pop(), ext = /\.([^.]+)$/.exec(name);
    for (const k of OWN) if (name && (LANGS[k].files.split(" ").indexOf(name) >= 0 || ext && LANGS[k].ext.split(" ").indexOf(ext[1].toLowerCase()) >= 0)) return k;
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
    module.exports = { COLORS, LANGS, SAMPLE, learn, byName, list, tokens, States, stateAt, forget, symbols, words, prefixAt, html };
