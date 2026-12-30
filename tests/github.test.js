const test = require("node:test");
const assert = require("node:assert/strict");
const G = require("../lib/github.js");

const pr = (repo, number, state, extra) => Object.assign({ number, title: "T" + number, url: "https://github.com/" + repo + "/pull/" + number, isDraft: false,
    repository: { nameWithOwner: repo }, commits: { nodes: [{ commit: { statusCheckRollup: state ? { state } : null } }] } }, extra || {});
const GQL = JSON.stringify({ data: { viewer: { pullRequests: { nodes: [
    pr("me/sell", 17, "SUCCESS"), pr("me/dot", 13, "FAILURE"), pr("me/x", 2, "PENDING", { isDraft: true }), pr("me/y", 5, null),
] } } } });

test("parse: the viewer's open PRs with their checks' state; junk → []", () => {
    const l = G.parse(GQL);
    assert.equal(l.length, 4);
    assert.deepEqual(l[0], { repo: "me/sell", number: 17, title: "T17", url: "https://github.com/me/sell/pull/17", draft: false, checks: "ok" });
    assert.equal(l[1].checks, "fail");
    assert.equal(l[2].checks, "running");
    assert.equal(l[2].draft, true);
    assert.equal(l[3].checks, "none");
    assert.deepEqual(G.parse("not json"), []);
    assert.deepEqual(G.parse('{"errors":[{"message":"x"}]}'), []);
    const bad = JSON.stringify({ data: { viewer: { pullRequests: { nodes: [pr("me/a b", 1, "SUCCESS"), pr("me/ok", 2, "SUCCESS", { url: "javascript:alert(1)" })] } } } });
    assert.deepEqual(G.parse(bad), []);
});

test("alertsArgv: one sh loop over the PRs, repo and number as arguments, never in the script", () => {
    const argv = G.alertsArgv([{ repo: "me/sell", number: 17 }, { repo: "me/dot", number: 13 }]);
    assert.equal(argv[0], "sh");
    assert.equal(argv[1], "-c");
    assert.doesNotMatch(argv[2], /me\/sell|17/);
    assert.deepEqual(argv.slice(3), ["sh", "me/sell", "17", "me/dot", "13"]);
    assert.equal(G.alertsArgv([]), null);
    assert.equal(G.alertsArgv(Array.from({ length: 30 }, (_, i) => ({ repo: "a/b", number: i + 1 }))).length, 4 + 2 * G.MAX_PRS);
});

test("parseAlerts: 'repo number count' lines; an error (no code scanning) → no number", () => {
    assert.deepEqual(G.parseAlerts("me/sell 17 1\nme/dot 13 0\nme/x 2 -\ngarbage\n"), { "me/sell#17": 1, "me/dot#13": 0 });
});

test("summary: level red on failing checks or alerts, else running, else green", () => {
    const l = G.parse(GQL);
    let s = G.summary(l, {});
    assert.deepEqual([s.count, s.fail, s.running, s.alerts, s.level], [4, 1, 1, 0, "fail"]);
    s = G.summary(l.filter(p => p.checks !== "fail"), {});
    assert.equal(s.level, "running");
    s = G.summary([l[0]], { "me/sell#17": 2 });
    assert.deepEqual([s.alerts, s.level], [2, "fail"]);
    assert.equal(G.summary([l[0]], {}).level, "ok");
    assert.equal(G.summary([], {}).level, "none");
    assert.equal(G.summary([l[0]], {}).first, null);
    assert.equal(G.summary(l, {}).first.number, 13, "the first PR to look at: a failing one");
});

test("newlyRed: PRs red now that were not red before (one notification per change)", () => {
    const l = G.parse(GQL);
    assert.deepEqual(G.newlyRed(null, l, {}).map(p => p.number), [], "first read: nothing");
    const before = G.redKeys(l.filter(p => p.number !== 13), {});
    assert.deepEqual(G.newlyRed(before, l, {}).map(p => p.number), [13]);
    assert.deepEqual(G.newlyRed(G.redKeys(l, {}), l, { "me/sell#17": 1 }).map(p => p.number), [17]);
});

test("a failed list while gh is still signed in waits and backs off instead of asking GitHub again at once (B9)", () => {
    const P = require("../lib/proc.js");
    assert.deepEqual(G.afterCheck(0, false), { installed: true, signedIn: true, refresh: true, retry: false });
    assert.deepEqual(G.afterCheck(0, true), { installed: true, signedIn: true, refresh: false, retry: true });
    assert.deepEqual(G.afterCheck(1, true), { installed: true, signedIn: false, refresh: false, retry: false });
    assert.deepEqual(G.afterCheck(2, false), { installed: false, signedIn: false, refresh: false, retry: false });
    let t = 0, calls = 0, fails = 0;
    const hour = 3600000;
    while (t < hour) {
        calls++;
        const s = G.afterCheck(0, true);
        if (!s.retry) break;
        const p = P.restartPlan({ fails }, 0, { base: 30000, cap: 600000 });
        fails = p.fails; t += p.delay;
    }
    assert.ok(calls <= 12, "calls to the API in an hour of errors: " + calls);
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "services", "GitHub.qml"), "utf8");
    assert.match(src, /function refresh\(\): void \{ if \(users > 0 && ready && !lister\.running && !alerter\.running\) lister\.running = true; \}/, "no list with no one looking");
    assert.match(src, /onExited: code => \{ if \(code !== 0\) \{ check\.failed = true; check\.running = true; \} else retry\.succeeded\(\); \}/);
    assert.match(src, /const s = G\.afterCheck\(code, check\.failed\);/);
    assert.match(src, /RetryLater \{ id: retry; active: root\.users > 0 && root\.ready; onDue: root\.refresh\(\) \}/, "it comes back by itself once the API works");
});
