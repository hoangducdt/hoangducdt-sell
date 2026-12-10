// Decide whether a launcher query is a calculation, and clean qalc output.

const OP_END = /[+\-*/^%(,.=]\s*$/;

function _balanced(s) {
    let d = 0;
    for (const c of s) {
        if (c === "(") d++;
        else if (c === ")" && --d < 0) return false;
    }
    return d === 0;
}

// "10 km to mi", "100 °F sang °C", "5 kg -> lb": a number, a unit, a "to" word, a unit → qalc's
// "<n> <unit> to -<unit>" (a decimal comma becomes a point; "-" = one unit, not "6 mi + 376 yd + …").
// null when it isn't one.
const UNIT = "[A-Za-zµ°Ω$€£¥][A-Za-z0-9µ°Ω/²³^*·$€£¥]*";
const CONV = new RegExp("^(\\d+(?:[.,]\\d+)?)\\s*(" + UNIT + ")\\s+(?:to|in|sang|->|→)\\s+(" + UNIT + ")$", "i");
function conversion(q) {
    const m = CONV.exec(q);
    return m ? m[1].replace(",", ".") + (/\s/.test(q.slice(m[1].length, m[1].length + 1)) ? " " : "") + m[2] + " to -" + m[3] : null;
}

// The qalc command line. qalc follows LC_NUMERIC: under vi_VN/de_DE it reads "1.5" as 15, so the
// decimal sign is pinned to the point (what expression() produces and the keypad types).
function argv(expr) { return ["qalc", "-t", "-s", "decimal comma off", expr]; }

// Returns the expression to evaluate, or null.
function expression(query) {
    let q = String(query).trim();
    const conv = conversion(q);
    if (conv) return conv;
    let forced = false;
    if (q.startsWith("=")) {
        forced = true;
        q = q.slice(1).trim();
    }
    if (!q || OP_END.test(q) || !_balanced(q)) return null;
    if (forced) return q;
    if (!/^[\d\s.,+\-*/^()%]+$/.test(q)) return null;
    if (!/\d\s*[+\-*/^%]\s*[\d(]/.test(q)) return null;
    return q;
}

function result(expr, out) {
    const r = String(out || "").trim().split("\n")[0].trim().replace(/\u2212/g, "-");
    const squash = s => s.replace(/\s+/g, "");
    // qalc echoes (re-spaced) what it cannot evaluate, e.g. "10/0" → "10 / 0".
    if (!r || /^error/i.test(r) || squash(r) === squash(expr)) return null;
    return r;
}

if (typeof module !== "undefined") module.exports = { expression, conversion, argv, result };
