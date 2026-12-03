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
function parseLog(text) {
    const out = [];
    for (const line of String(text || "").split("\n")) {
        const p = line.split("\t");
        if (p.length < 3 || !HASH.test(p[0])) continue;
        const subject = p.slice(2).join("\t");
        if (/^docs\b/i.test(subject)) continue;
        out.push({ hash: p[0], date: p[1], subject });
    }
    return out;
}

if (typeof module !== "undefined") module.exports = { decide, parseState, logArgv, parseLog };
