const HASH = /^[0-9a-f]{7,40}$/;

function decide(seen, head, hasConfig) {
    if (!HASH.test(head || "")) return { show: "", state: null };
    if (!seen) return { show: hasConfig ? "" : "welcome", state: { seen: head, prev: "" } };
    if (seen.seen === head) return { show: "", state: null };
    return { show: "updated", state: { seen: head, prev: seen.seen } };
}

function parseState(text) {
    try {
        const o = JSON.parse(String(text));
        if (!o || !HASH.test(o.seen || "")) return null;
        return { seen: o.seen, prev: HASH.test(o.prev || "") ? o.prev : "" };
    } catch (e) { return null; }
}

const FMT = ["log", "--no-merges", "--date=short", "--format=%h%x09%ad%x09%s"];
function logArgv(dir, prev) {
    const base = ["git", "-C", dir].concat(FMT);
    return HASH.test(prev || "") ? base.concat(["-n", "40", prev + "..HEAD"]) : base.concat(["-n", "15"]);
}

const SUBJECT_MAX = 100;
const HIDDEN_TYPES = /^(ci|test|tests|docs|refactor|chore|style|build)(\([^)]*\))?!?:/i;
function userSubject(s) {
    let t = String(s || "").trim();
    if (/^Merge (pull request|branch|remote-tracking|commit|tag)\b/.test(t)) return "";
    t = t.replace(/^audit \d+(?:(?:\s+|\s*,\s*)`?[A-Z]+\d*#[A-Za-z]*\d+`?)+\s*(?:\([^)]*\)\s*)?[—:]\s*/i, "");
    if (/^docs\b/i.test(t) || /^▶/.test(t) || HIDDEN_TYPES.test(t)) return "";
    t = t.replace(/^[a-z]+(\([^)]*\))?!?:\s*/i, "");
    const code = "[A-Z]+\\d*#[A-Za-z]*\\d+";
    t = t.replace(new RegExp("^\\d+(\\.\\d+)*(\\s*\\([^)]*\\))?(\\s+(CRITICAL|HIGH|MEDIUM|LOW))?((\\s+|\\s*,\\s*)`?" + code + "`?(\\s*[=+]\\s*`?" + code + "`?)*)*(\\s*\\([^)]*\\))?(\\s+xong)?\\s*:\\s*"), "");
    t = t.replace(/^\d+(\.\d+)+\s+(?=\D)/, "");
    t = t.replace(/\s+—\s+test$/i, "").trim();
    t = t.replace(/\s*\((?:[0-9a-f]{7,40}|dot\s+\d+(?:\.\d+)*)\)/g, "").trim();
    const full = t;
    t = t.split(/\s+—\s+|;\s+/)[0].replace(/\s*\(3 bản\)$/, "").trim();
    if (!t || /^▶/.test(t) || /^(làm tiếp|nhật ký|ghi |roadmap|tách |test|kiểm thật|bản đồ kiến trúc|tài liệu)/i.test(t) || /nhật ký|làm tiếp từ đây/i.test(full)) return "";
    const chars = Array.from(t);
    if (chars.length > SUBJECT_MAX) t = chars.slice(0, SUBJECT_MAX - 1).join("").replace(/\s+\S*$/, "") + "…";
    return t.charAt(0).toUpperCase() + t.slice(1);
}

function parseLog(text) {
    const out = [];
    for (const line of String(text || "").split("\n")) {
        const p = line.split("\t");
        if (p.length < 3 || !HASH.test(p[0])) continue;
        const subject = userSubject(p.slice(2).join("\t"));
        if (!subject) continue;
        out.push({ hash: p[0], date: p[1], subject });
    }
    return out;
}

if (typeof module !== "undefined") module.exports = { SUBJECT_MAX, decide, parseState, logArgv, parseLog, userSubject };
