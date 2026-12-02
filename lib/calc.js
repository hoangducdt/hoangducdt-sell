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

// Returns the expression to evaluate, or null.
function expression(query) {
    let q = String(query).trim();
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

if (typeof module !== "undefined") module.exports = { expression, result };
