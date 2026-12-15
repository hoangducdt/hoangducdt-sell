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
// Currency codes (6.11): qalc knows them (rates from the Internet, `qalc -e`) but only in upper case.
const CURRENCIES = ("USD EUR VND CNY JPY KRW GBP AUD CAD CHF HKD TWD SGD THB MYR IDR PHP INR RUB NZD SEK NOK DKK PLN CZK " +
    "HUF TRY BRL MXN ZAR AED SAR ILS KHR LAK MMK BTC").split(" ");
const _cur = u => CURRENCIES.indexOf(String(u).toUpperCase()) >= 0;
function conversion(q) {
    const m = CONV.exec(q);
    if (!m) return null;
    const money = _cur(m[2]) && _cur(m[3]);
    const from = money ? m[2].toUpperCase() : m[2], to = money ? m[3].toUpperCase() : m[3];
    return m[1].replace(",", ".") + (/\s/.test(q.slice(m[1].length, m[1].length + 1)) ? " " : "") + from + " to -" + to;
}
function isCurrency(expr) {
    const m = /^[\d.]+\s*(\S+) to -(\S+)$/.exec(String(expr || ""));
    return !!m && _cur(m[1]) && _cur(m[2]);
}
// Rates older than a day → the next currency query runs `qalc -e` (fetches them) first.
function ratesStale(at, now) { return now - at > 86400000; }

// The qalc command line. qalc follows LC_NUMERIC: under vi_VN/de_DE it reads "1.5" as 15, so the
// decimal sign is pinned to the point (what expression() produces and the keypad types).
function argv(expr, refresh) {
    return ["qalc", "-t"].concat(refresh ? ["-e"] : []).concat(["-s", "decimal comma off", expr]);
}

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

if (typeof module !== "undefined") module.exports = { expression, conversion, isCurrency, ratesStale, argv, result };
