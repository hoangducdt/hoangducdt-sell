// 6.51.1: a small syntax highlighter for the clipboard's code preview (lib/clipkind.js lang) —
// HTML for a Text in RichText: comments, strings, numbers, keywords as coloured spans; everything
// else escaped. Line by line (a string or block comment never spans lines); a preview, not a parser.

const KW = {
    js: "async await break case catch class const continue default delete do else export extends false finally for from function if import in instanceof let new null of return static super switch this throw true try typeof undefined var void while yield",
    qml: "alias as break case const default else false for function if import in let null property readonly required return signal switch this true var while",
    python: "and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return self True try while with yield",
    shell: "case do done echo elif else esac exit export fi for function if in local printf read return set shift source then unset until while",
    c: "auto bool break case char const continue default do double else enum extern float for goto if include int long return short signed sizeof static struct switch typedef union unsigned void volatile while",
    css: "important",
    json: "true false null"
};
const HASH = { python: true, shell: true };

function _esc(s) { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
function _span(c, t) { return '<span style="color:' + c + '">' + _esc(t) + "</span>"; }

function _line(l, lang, kw, col) {
    const comment = HASH[lang] ? "#.*" : lang === "text" ? "(?!)" : "\\/\\/.*|\\/\\*.*?\\*\\/";
    const re = new RegExp("(" + comment + ")|(\"(?:[^\"\\\\]|\\\\.)*\"|'(?:[^'\\\\]|\\\\.)*'|`(?:[^`\\\\]|\\\\.)*`)|(\\b\\d+(?:\\.\\d+)?\\b)|([A-Za-z_][\\w]*)", "g");
    let out = "", at = 0;
    for (let m = re.exec(l); m; m = re.exec(l)) {
        out += _esc(l.slice(at, m.index));
        if (m[1] !== undefined) out += _span(col.comment, m[1]);
        else if (m[2] !== undefined) out += _span(col.string, m[2]);
        else if (m[3] !== undefined) out += _span(col.number, m[3]);
        else out += kw[m[4]] ? _span(col.keyword, m[4]) : _esc(m[4]);
        at = m.index + m[0].length;
    }
    out += _esc(l.slice(at));
    const lead = /^ */.exec(out)[0].length;   // indentation kept (RichText folds spaces)
    return "&nbsp;".repeat(lead) + out.slice(lead);
}

// text → HTML; col = { comment, string, number, keyword } colours; at most `max` lines (then "…")
function html(text, lang, col, max) {
    const kw = {};
    for (const w of (KW[lang] || "").split(" ")) if (w) kw[w] = true;
    let lines = String(text || "").split("\n");
    const cut = max > 0 && lines.length > max;
    if (cut) lines = lines.slice(0, max);
    return lines.map(l => _line(l.replace(/\t/g, "    "), lang, kw, col)).join("<br>") + (cut ? "<br>…" : "");
}

if (typeof module !== "undefined") module.exports = { html, KW };
