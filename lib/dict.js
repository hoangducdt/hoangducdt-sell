// 6.80: dictionary — "/define <word>" in the launcher. Definitions from the Wiktionary REST API
// (en.wiktionary.org: every language's words, explained in English). Plain functions (no .pragma):
// also loaded by node for the tests. The markup → text step is passed in (lib/traytip.js plain).

var API = "https://en.wiktionary.org/api/rest_v1/page/definition/";
var MAX_GROUPS = 5, MAX_DEFS = 3;

// a word or a short phrase: letters of any script, digits, spaces, - and '; no punctuation or control
// character, not starting with -
function validWord(w) {
    var s = String(w == null ? "" : w);
    if (/[\x00-\x1f\x7f]/.test(s)) return null;
    s = s.trim().replace(/ +/g, " ");
    if (!s || s.length > 60 || /^-/.test(s)) return null;
    // (a list of what is refused, not \p{L}: Unicode property escapes are not sure in QML's engine)
    return /[!"#$%&()*+,.\/:;<=>?@[\\\]^_`{|}~]/.test(s) ? null : s;
}

function argv(w) {
    var s = validWord(w);
    if (!s) return null;
    return ["curl", "-fsSL", "--proto", "=https", "--proto-redir", "=https", "--max-filesize", "2097152",
            "-m", "15", "-A", "sell-shell (dictionary)", API + encodeURIComponent(s)];
}

function pageUrl(w) {
    var s = validWord(w);
    return s ? "https://en.wiktionary.org/wiki/" + encodeURIComponent(s.replace(/ /g, "_")) : "";
}

// the answer → [{ language, pos, defs: [{ text, example }] }]: the UI language's entries first, then
// English, then the rest in the answer's order; empty meanings dropped
function parse(text, uiLang, plain) {
    var d;
    try { d = JSON.parse(String(text || "")); } catch (e) { return []; }
    if (!d || typeof d !== "object" || Array.isArray(d)) return [];
    var keys = Object.keys(d), first = [String(uiLang || ""), "en"];
    keys.sort(function (a, b) {
        var ia = first.indexOf(a), ib = first.indexOf(b);
        return (ia < 0 ? 9 : ia) - (ib < 0 ? 9 : ib);
    });
    var out = [];
    for (var k = 0; k < keys.length && out.length < MAX_GROUPS; k++) {
        var list = d[keys[k]];
        if (!Array.isArray(list)) continue;
        for (var i = 0; i < list.length && out.length < MAX_GROUPS; i++) {
            var e = list[i] || {}, defs = [];
            var src = Array.isArray(e.definitions) ? e.definitions : [];
            for (var j = 0; j < src.length && defs.length < MAX_DEFS; j++) {
                var t = plain(src[j] && src[j].definition, 300);
                if (!t) continue;
                var ex = src[j].parsedExamples && src[j].parsedExamples[0] && src[j].parsedExamples[0].example
                    || (Array.isArray(src[j].examples) ? src[j].examples[0] : "");
                defs.push({ text: t, example: plain(ex, 200) });
            }
            if (defs.length) out.push({ language: plain(e.language, 40) || keys[k], pos: plain(e.partOfSpeech, 40), defs: defs });
        }
    }
    return out;
}

if (typeof module !== "undefined") module.exports = { API, validWord, argv, pageUrl, parse };
