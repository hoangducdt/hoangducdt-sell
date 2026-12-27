function _compare(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
function _number(s) { const m = /-?\d+(?:[.,]\d+)?/.exec(s); return m ? parseFloat(m[0].replace(",", ".")) : Infinity; }
const LINES = {
    sortUp: l => l.slice().sort((a, b) => a.localeCompare(b)),
    sortDown: l => l.slice().sort((a, b) => b.localeCompare(a)),
    sortNumber: l => l.slice().sort((a, b) => _compare(_number(a), _number(b))),
    sortLength: l => l.slice().sort((a, b) => a.length - b.length),
    reverse: l => l.slice().reverse(),
    unique: l => { const seen = new Set(); return l.filter(x => !seen.has(x) && seen.add(x)); },
    dropEmpty: l => l.filter(x => /\S/.test(x)),
    trimEnd: l => l.map(x => x.replace(/[ \t\u00a0]+$/, "")),
    trimStart: l => l.map(x => x.replace(/^[ \t\u00a0]+/, "")),
    trimBoth: l => l.map(x => x.replace(/^[ \t\u00a0]+|[ \t\u00a0]+$/g, "")),
    join: l => [l.map((x, i) => i ? x.replace(/^\s+/, "") : x).join(" ")],
    toSpaces: l => l.map(x => { let out = ""; for (const c of x) out += c === "\t" ? " ".repeat(4 - out.length % 4) : c; return out; }),
    toTabs: l => l.map(x => x.replace(/^[ \t]+/, m => { let n = 0; for (const c of m) n += c === "\t" ? 4 - n % 4 : 1; return "\t".repeat(Math.floor(n / 4)) + " ".repeat(n % 4); }))
};

function _title(s) { return s.toLowerCase().replace(/(^|[\s\-_"'([{/])(\S)/g, (m, a, b) => a + b.toUpperCase()); }
const CASES = {
    upper: s => s.toUpperCase(),
    lower: s => s.toLowerCase(),
    title: _title,
    sentence: s => s.toLowerCase().replace(/(^\s*|[.!?]\s+|\n\s*)(\S)/g, (m, a, b) => a + b.toUpperCase()),
    invert: s => Array.from(s).map(c => c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase()).join("")
};

function commentLines(lines, mark) {
    const used = lines.filter(l => /\S/.test(l));
    if (!used.length) return lines;
    const on = used.every(l => l.replace(/^\s+/, "").indexOf(mark) === 0);
    if (on) return lines.map(l => { const at = l.indexOf(mark); return at < 0 ? l : l.slice(0, at) + l.slice(at + mark.length).replace(/^ /, ""); });
    const lead = used.reduce((n, l) => Math.min(n, /^\s*/.exec(l)[0].length), Infinity);
    return lines.map(l => /\S/.test(l) ? l.slice(0, lead) + mark + " " + l.slice(lead) : l);
}
function commentBlock(text, pair) {
    const s = text.replace(/^\s+|\s+$/g, ""), at = text.indexOf(s);
    if (s.length >= pair[0].length + pair[1].length && s.indexOf(pair[0]) === 0 && s.slice(-pair[1].length) === pair[1])
        return text.slice(0, at) + s.slice(pair[0].length, -pair[1].length).replace(/^ | $/g, "") + text.slice(at + s.length);
    return pair[0] + " " + text + " " + pair[1];
}
function sequence(spec, n) {
    const m = /^\s*(-?\d+)(?:\s*[:, ]\s*([+-]?\d+))?\s*$/.exec(spec);
    if (!m) return Array.from({ length: n }, () => spec);
    const first = parseInt(m[1], 10), step = m[2] === undefined ? 1 : parseInt(m[2], 10), pad = /^-?0\d/.test(m[1]) ? m[1].replace("-", "").length : 0;
    return Array.from({ length: n }, (_, i) => { const v = first + i * step; return (v < 0 ? "-" : "") + String(Math.abs(v)).padStart(pad, "0"); });
}

function _jsonTokens(text) {
    const out = [], re = /\s+|"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s{}[\],:"]+/g;
    let m;
    while ((m = re.exec(text)) !== null) if (/\S/.test(m[0])) out.push(m[0]);
    return out;
}
function jsonError(text) { try { JSON.parse(text); return ""; } catch (e) { return String(e.message || e); } }
function jsonPretty(text, unit) {
    if (jsonError(text)) return null;
    const t = _jsonTokens(text), pad = n => "\n" + (unit || "  ").repeat(n);
    let out = "", depth = 0;
    for (let i = 0; i < t.length; i++) {
        const x = t[i];
        if (x === "{" || x === "[") {
            if (t[i + 1] === (x === "{" ? "}" : "]")) { out += x + t[++i]; continue; }
            out += x + pad(++depth);
        } else if (x === "}" || x === "]") out += pad(--depth) + x;
        else if (x === ",") out += x + pad(depth);
        else out += x === ":" ? ": " : x;
    }
    return out;
}
function jsonSmall(text) { return jsonError(text) ? null : _jsonTokens(text).join(""); }

function xmlPretty(text, unit) {
    const parts = text.match(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<![^>]*>|<\/?[^\s>/]+(?:\s+(?:"[^"]*"|'[^']*'|[^"'>])*)?\/?>|[^<]+/g);
    if (!parts || parts.join("") !== text) return null;
    const kinds = parts.map(p => p[0] !== "<" ? (/\S/.test(p) ? "text" : "gap") : p[1] === "/" ? "close" : p[1] === "!" || p[1] === "?" ? "other" : /\/>$/.test(p) ? "single" : "open");
    const mixed = [], stack = [], names = [];
    for (let i = 0; i < parts.length; i++) {
        if (kinds[i] === "open") { stack.push(i); if (/\sxml:space\s*=\s*["']preserve/.test(parts[i])) mixed[i] = true; names.push(/^<([^\s>]+)/.exec(parts[i])[1]); }
        else if (kinds[i] === "close") {
            if (!stack.length || names.pop() !== /^<\/([^\s>]+)/.exec(parts[i])[1]) return null;
            const from = stack.pop();
            if (mixed[from]) mixed[from] = i;
        } else if (stack.length && (kinds[i] === "text" || /^<!\[CDATA/.test(parts[i]))) mixed[stack[stack.length - 1]] = true;
    }
    if (stack.length) return null;
    const out = [], pad = n => (unit || "  ").repeat(n);
    let depth = 0;
    for (let i = 0; i < parts.length; i++) {
        if (kinds[i] === "gap") continue;
        if (kinds[i] === "close") { out.push(pad(--depth) + parts[i]); continue; }
        if (kinds[i] === "open" && mixed[i]) { out.push(pad(depth) + parts.slice(i, mixed[i] + 1).join("")); i = mixed[i]; continue; }
        if (kinds[i] === "open" && kinds[i + 1] === "close") { out.push(pad(depth) + parts[i] + parts[i + 1]); i++; continue; }
        out.push(pad(depth) + parts[i].replace(/^\s+|\s+$/g, ""));
        if (kinds[i] === "open") depth++;
    }
    return out.join("\n");
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function _bytes(text) {
    const out = [], s = encodeURIComponent(text);
    for (let i = 0; i < s.length; i++) {
        if (s[i] === "%") { out.push(parseInt(s.slice(i + 1, i + 3), 16)); i += 2; }
        else out.push(s.charCodeAt(i));
    }
    return out;
}
function _text(bytes) { try { return decodeURIComponent(bytes.map(b => "%" + (b < 16 ? "0" : "") + b.toString(16)).join("")); } catch (e) { return null; } }
function toBase64(text) {
    const b = _bytes(text);
    let out = "";
    for (let i = 0; i < b.length; i += 3) {
        const n = b[i] << 16 | (b[i + 1] || 0) << 8 | (b[i + 2] || 0);
        out += B64[n >> 18] + B64[n >> 12 & 63] + (i + 1 < b.length ? B64[n >> 6 & 63] : "=") + (i + 2 < b.length ? B64[n & 63] : "=");
    }
    return out;
}
function fromBase64(text) {
    const s = text.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
    if (!s || /[^A-Za-z0-9+/]/.test(s) || s.length % 4 === 1) return null;
    const out = [];
    for (let i = 0; i < s.length; i += 4) {
        const v = [0, 1, 2, 3].map(j => i + j < s.length ? B64.indexOf(s[i + j]) : -1);
        const n = v[0] << 18 | v[1] << 12 | Math.max(0, v[2]) << 6 | Math.max(0, v[3]);
        out.push(n >> 16 & 255);
        if (v[2] >= 0) out.push(n >> 8 & 255);
        if (v[3] >= 0) out.push(n & 255);
    }
    return _text(out);
}
const CODES = {
    base64: toBase64,
    unbase64: fromBase64,
    url: s => { try { return encodeURIComponent(s); } catch (e) { return null; } },
    unurl: s => { try { return decodeURIComponent(s.replace(/\+/g, " ")); } catch (e) { return null; } },
    hex: s => _bytes(s).map(b => (b < 16 ? "0" : "") + b.toString(16)).join(" "),
    unhex: s => { const t = s.replace(/0x|[\s,]/g, ""); return !t || /[^0-9a-f]/i.test(t) || t.length % 2 ? null : _text(t.match(/../g).map(x => parseInt(x, 16))); },
    html: s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"),
    unhtml: s => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&amp;/g, "&")
};

function count(text) {
    const words = text.match(/\S+/g);
    return { letters: Array.from(text).length, words: words ? words.length : 0, lines: text === "" ? 0 : text.split("\n").length };
}

if (typeof module !== "undefined")
    module.exports = { LINES, CASES, CODES, commentLines, commentBlock, sequence, jsonError, jsonPretty, jsonSmall, xmlPretty, toBase64, fromBase64, count };
