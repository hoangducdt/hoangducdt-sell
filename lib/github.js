// 6.149: the bar's GitHub chip (docs/6.149-github-chip.md) — the user's open pull requests (`gh api graphql`:
// one call), each with the state of its checks, and the open code-scanning alerts of each (asked for the
// PR's merge ref, refs/pull/N/merge — the alerts GitHub shows on the PR). gh keeps the login; nothing is
// stored here.

const MAX_PRS = 10;
const QUERY = "query { viewer { pullRequests(states: OPEN, first: 20, orderBy: {field: UPDATED_AT, direction: DESC}) { nodes { " +
    "number title url isDraft repository { nameWithOwner } commits(last: 1) { nodes { commit { statusCheckRollup { state } } } } } } } }";
function listArgv() { return ["gh", "api", "graphql", "-f", "query=" + QUERY]; }

const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
function _checks(state) {
    if (state === "SUCCESS") return "ok";
    if (state === "FAILURE" || state === "ERROR") return "fail";
    if (state === "PENDING" || state === "EXPECTED") return "running";
    return "none";
}
function parse(text) {
    let d;
    try { d = JSON.parse(String(text || "")); } catch (e) { return []; }
    const nodes = d && d.data && d.data.viewer && d.data.viewer.pullRequests && d.data.viewer.pullRequests.nodes;
    if (!Array.isArray(nodes)) return [];
    const out = [];
    for (const n of nodes) {
        const repo = n && n.repository && n.repository.nameWithOwner;
        const url = String((n && n.url) || "");
        if (!REPO_RE.test(String(repo || "")) || !Number.isInteger(n.number) || n.number <= 0) continue;
        if (url !== "https://github.com/" + repo + "/pull/" + n.number) continue;
        const c = n.commits && n.commits.nodes && n.commits.nodes[0] && n.commits.nodes[0].commit;
        out.push({ repo, number: n.number, title: String(n.title || ""), url, draft: !!n.isDraft,
                   checks: _checks(c && c.statusCheckRollup ? c.statusCheckRollup.state : null) });
    }
    return out;
}

// the open alerts of each PR (at most MAX_PRS): prints "repo number count", or "repo number -" when the
// repository has no code scanning (or no access)
const ALERTS_SH = 'while [ "$#" -ge 2 ]; do ' +
    'n=$(gh api "repos/$1/code-scanning/alerts?state=open&ref=refs/pull/$2/merge&per_page=100" --jq length 2>/dev/null) || n=-; ' +
    'printf "%s %s %s\\n" "$1" "$2" "${n:--}"; shift 2; done';
function alertsArgv(prs) {
    const l = (prs || []).filter(p => REPO_RE.test(p.repo) && Number.isInteger(p.number)).slice(0, MAX_PRS);
    if (!l.length) return null;
    return ["sh", "-c", ALERTS_SH, "sh"].concat(...l.map(p => [p.repo, String(p.number)]));
}
function parseAlerts(text) {
    const out = {};
    for (const line of String(text || "").split("\n")) {
        const m = /^(\S+) (\d+) (\d+)$/.exec(line.trim());
        if (m && REPO_RE.test(m[1])) out[m[1] + "#" + m[2]] = Number(m[3]);
    }
    return out;
}

const keyOf = p => p.repo + "#" + p.number;
function _red(p, alerts) { return p.checks === "fail" || (alerts[keyOf(p)] ?? 0) > 0; }
// { count, fail, running, alerts, level: none | ok | running | fail, first: the PR to open first (a red one) }
function summary(prs, alerts) {
    const l = prs || [], a = alerts || {};
    const fail = l.filter(p => p.checks === "fail").length, running = l.filter(p => p.checks === "running").length;
    const al = l.reduce((t, p) => t + (a[keyOf(p)] ?? 0), 0);
    const red = l.filter(p => _red(p, a));
    return { count: l.length, fail, running, alerts: al,
             level: !l.length ? "none" : red.length ? "fail" : running ? "running" : "ok", first: red[0] || null };
}
function redKeys(prs, alerts) { return (prs || []).filter(p => _red(p, alerts || {})).map(keyOf); }
// red now and not before (before null: the first reading — nothing to tell)
function newlyRed(before, prs, alerts) {
    if (!before) return [];
    return (prs || []).filter(p => _red(p, alerts || {}) && before.indexOf(keyOf(p)) < 0);
}

if (typeof module !== "undefined") module.exports = { MAX_PRS, listArgv, parse, alertsArgv, parseAlerts, summary, redKeys, newlyRed, keyOf };
