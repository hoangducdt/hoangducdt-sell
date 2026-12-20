// First start greeting and "Có gì mới" after an update (services/Welcome.qml, Settings → Giới thiệu).
// The version is the shell checkout's HEAD (git); ~/.local/state/hoangducdt/welcome.json keeps
// { seen, prev }: the version last started and the one before it (where "what's new" starts).

const HASH = /^[0-9a-f]{7,40}$/;

// seen: parseState() of the state file (null = none) · head: `git rev-parse --short HEAD` ("" = not a
// git checkout) · hasConfig: config.json exists (someone already used the shell before this arrived)
// → { show: "welcome" | "updated" | "", state: what to write (null = nothing) }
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

// documentation-only commits ("docs …") say nothing to someone using the shell
// What a user can read of a commit subject (audit 3 R4#9): the work-item codes in front ("4.16.2
// R1#7, R2#3: …", "5.37: …") taken off, the trailing "— test" too; bookkeeping commits (docs,
// notes, "continue from here", roadmap, a test alone) left out → "" when nothing is left to show.
// Shown short (audit 11 R4#6: 200–400 characters each): the conventional "type(scope): " taken off — a type
// a user has nothing to read in (ci, test, docs, refactor, chore, style, build) left out —, cut at the first
// " — " or "; " (what follows is how it was done / checked) and at SUBJECT_MAX characters.
const SUBJECT_MAX = 100;
const HIDDEN_TYPES = /^(ci|test|tests|docs|refactor|chore|style|build)(\([^)]*\))?!?:/i;
function userSubject(s) {
    let t = String(s || "").trim();
    // (a "▶ …" line marks where work stands — internal, audit 5 R4#10)
    if (/^docs\b/i.test(t) || /^▶/.test(t) || HIDDEN_TYPES.test(t)) return "";
    t = t.replace(/^[a-z]+(\([^)]*\))?!?:\s*/i, "");
    // (codes: "R1#7", joined "R1#7+R5#5", "R2#7=`R3#L5a`", a list with commas; a level word in front: LOW…)
    const code = "[A-Z]+\\d*#[A-Za-z]*\\d+";
    t = t.replace(new RegExp("^\\d+(\\.\\d+)*(\\s*\\([^)]*\\))?(\\s+(CRITICAL|HIGH|MEDIUM|LOW))?((\\s+|\\s*,\\s*)`?" + code + "`?(\\s*[=+]\\s*`?" + code + "`?)*)*(\\s*\\([^)]*\\))?(\\s+xong)?\\s*:\\s*"), "");
    t = t.replace(/^\d+(\.\d+)+\s+(?=\D)/, "");   // ("5.48 Giới hạn sạc pin: …" — a number before a title)
    t = t.replace(/\s+—\s+test$/i, "").trim();
    // commit hashes and the installer's item numbers in brackets (audit 4 R4#F6)
    t = t.replace(/\s*\((?:[0-9a-f]{7,40}|dot\s+\d+(?:\.\d+)*)\)/g, "").trim();
    const full = t;
    t = t.split(/\s+—\s+|;\s+/)[0].replace(/\s*\(3 bản\)$/, "").trim();
    if (!t || /^▶/.test(t) || /^(làm tiếp|nhật ký|ghi |roadmap|tách |test|kiểm thật|bản đồ kiến trúc|tài liệu)/i.test(t) || /nhật ký|làm tiếp từ đây/i.test(full)) return "";
    if (t.length > SUBJECT_MAX) t = t.slice(0, SUBJECT_MAX - 1).replace(/\s+\S*$/, "") + "…";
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
