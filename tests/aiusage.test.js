// 6.139.1: AI usage limits — three sources, one shape (lib/aiusage.js)
const test = require("node:test");
const assert = require("node:assert/strict");
const U = require("../lib/aiusage.js");

const NOW = Date.UTC(2026, 11, 17, 4, 0, 0);
const sec = ms => Math.round(ms / 1000);

// the shapes seen on the test machine (2026-12-17), numbers made up
const codexLine = JSON.stringify({ timestamp: "2026-12-17T04:00:00Z", type: "event_msg", payload: { type: "token_count", info: null,
    rate_limits: { limit_id: "codex", limit_name: null, primary: { used_percent: 27.0, window_minutes: 300, resets_at: sec(NOW + 3600e3) },
                   secondary: { used_percent: 71.0, window_minutes: 10080, resets_at: sec(NOW + 86400e3) }, credits: { has_credits: false } } } });
const agy = { status: "SUCCESS", command: { name: "usage", data: { groups: [
    { name: "Gemini Models", buckets: [
        { id: "gemini-weekly", name: "Weekly Limit Remaining", window: "weekly", remaining_fraction: 0.25, reset_time: new Date(NOW + 5 * 86400e3).toISOString() },
        { id: "gemini-5h", name: "Five Hour Limit Remaining", window: "5h", remaining_fraction: 0.8, reset_time: new Date(NOW + 7200e3).toISOString() }] },
    { name: "Claude and GPT models", buckets: [
        { id: "3p-weekly", window: "weekly", remaining_fraction: 1 }, { id: "3p-5h", window: "5h", remaining_fraction: 1 }] }] } } };
const claude = { model: { id: "x" }, rate_limits: {
    five_hour: { used_percentage: 42, resets_at: sec(NOW + 1800e3) },
    seven_day: { used_percentage: 12.5, resets_at: new Date(NOW + 3 * 86400e3).toISOString() },
    spend_limit: { used_usd: 3, limit_usd: 10 } } };

test("parseCodex: the 5-hour and weekly windows of a token_count line", () => {
    const u = U.parseCodex(codexLine, NOW);
    assert.equal(u.tool, "codex");
    assert.deepEqual(u.windows.map(w => [w.kind, w.used, w.resetsAt]), [["5h", 27, NOW + 3600e3], ["week", 71, NOW + 86400e3]]);
    assert.equal(U.parseCodex("not json", NOW), null);
    assert.equal(U.parseCodex(JSON.stringify({ type: "event_msg", payload: {} }), NOW), null);
});

test("parseAgy: every bucket, used = 1 − remaining, grouped by model family", () => {
    const u = U.parseAgy(agy, NOW);
    assert.equal(u.tool, "antigravity");
    assert.equal(u.windows.length, 4);
    const g5 = u.windows.find(w => w.id === "gemini-5h");
    assert.equal(g5.kind, "5h"); assert.equal(g5.group, "Gemini Models"); assert.equal(Math.round(g5.used), 20);
    assert.equal(g5.resetsAt, NOW + 7200e3);
    assert.equal(u.windows.find(w => w.id === "gemini-weekly").kind, "week");
    assert.equal(u.windows.find(w => w.id === "3p-5h").resetsAt, 0);   // no reset time given
    assert.equal(U.parseAgy({ status: "ERROR" }, NOW), null);
    assert.equal(U.parseAgy(null, NOW), null);
});

test("parseClaude: the statusline's rate_limits (seconds or ISO reset times); spend limits are not windows", () => {
    const u = U.parseClaude(claude, NOW);
    assert.equal(u.tool, "claude");
    assert.deepEqual(u.windows.map(w => [w.kind, w.used, w.resetsAt]), [["5h", 42, NOW + 1800e3], ["week", 12.5, NOW + 3 * 86400e3]]);
    const m = U.parseClaude({ rate_limits: { seven_day_opus: { used_percentage: 80 } } }, NOW);
    assert.equal(m.windows[0].kind, "week"); assert.equal(m.windows[0].group, "opus");
    assert.equal(U.parseClaude({}, NOW), null);
    assert.equal(U.parseClaude({ rate_limits: {} }, NOW), null);
});

test("a window past its reset time counts as unused", () => {
    const old = U.parseCodex(codexLine, NOW);
    const later = U.fresh(old, NOW + 2 * 3600e3);   // the 5-hour window has reset, the week has not
    assert.equal(later.windows.find(w => w.kind === "5h").used, 0);
    assert.equal(later.windows.find(w => w.kind === "week").used, 71);
});

test("summary: the tightest window, its level, windows in order (5 hours, week, others)", () => {
    const s = U.summary(U.parseCodex(codexLine, NOW), NOW);
    assert.equal(s.top, 71); assert.equal(s.level, "warn"); assert.equal(s.topKind, "week");
    assert.deepEqual(s.windows.map(w => w.kind), ["5h", "week"]);
    assert.equal(U.summary(U.parseClaude({ rate_limits: { five_hour: { used_percentage: 95 } } }, NOW), NOW).level, "high");
    assert.equal(U.summary(U.parseAgy(agy, NOW), NOW).top, 75);
    assert.equal(U.summary(null, NOW), null);
});

test("left: time until a reset as days / hours / minutes, null when unknown or past", () => {
    const H = 3600e3, M = 60e3;
    assert.deepEqual(U.left(NOW + 2 * H + 13 * M + 20e3, NOW), { d: 0, h: 2, m: 14 });   // rounded up to the minute
    assert.deepEqual(U.left(NOW + 3 * 24 * H + 4 * H, NOW), { d: 3, h: 4, m: 0 });
    assert.deepEqual(U.left(NOW + 30e3, NOW), { d: 0, h: 0, m: 1 });
    assert.equal(U.left(0, NOW), null);
    assert.equal(U.left(NOW - 1, NOW), null);
});

test("shown: a chip per tool that is installed, switched on and has numbers", () => {
    const st = { claude: null, codex: { top: 71 }, antigravity: { top: 10 } };
    const have = { claude: true, codex: true, agy: true };
    assert.deepEqual(U.shown(st, have, { codex: true, antigravity: true, claude: true }), ["codex", "antigravity"]);
    assert.deepEqual(U.shown(st, have, { codex: false }), ["antigravity"]);
    assert.deepEqual(U.shown(st, { codex: true }, {}), ["codex"]);   // (agy not installed)
    assert.deepEqual(U.shown(null, have, {}), []);
});

// 6.155.2: Claude Code has numbers only once its statusline hook runs — its chip shows anyway (installed,
// switched on), so the drawer can say how to connect it
test("shown: Claude without numbers when asked to keep it", () => {
    const st = { claude: null, codex: { top: 71 }, antigravity: null };
    const have = { claude: true, codex: true, agy: true };
    assert.deepEqual(U.shown(st, have, {}, ["claude"]), ["claude", "codex"]);
    assert.deepEqual(U.shown(st, have, { claude: false }, ["claude"]), ["codex"]);
    assert.deepEqual(U.shown(st, { codex: true }, {}, ["claude"]), ["codex"]);   // (not installed)
});

// audit 10 R5#3: `agy usage --json` (1.3 CPU-seconds and a network call each time) and the codex read
// went on while the screens were off or locked — nobody sees the chips then
test("the usage polls stop while the screens are off or locked", () => {
    const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/AiUsage.qml"), "utf8");
    // (6.161: agy, claude /usage and codex app-server through pollServers)
    const timers = [...src.matchAll(/Timer \{[^{}]*running:([^\n;]*)[^{}]*onTriggered:[^\n]*(pollServers|codexProc)/g)];
    assert.equal(timers.length, 2, "the servers' and the codex log's timers");
    for (const t of timers) assert.match(t[1], /!Idle\.screensOff && !ShellState\.locked/, t[2]);
});

test("shown: Codex installed, no session yet → its chip stays (says how its numbers come); Antigravity does not", () => {
    const have = { claude: true, codex: true, agy: true };
    assert.deepEqual(U.shown({}, have, {}, U.KEEP), ["claude", "codex"]);
    assert.deepEqual(U.shown({}, have, { codex: false }, U.KEEP), ["claude"]);
    assert.deepEqual(U.shown({}, { agy: true }, {}, U.KEEP), []);
});

// the chip: the maker's icon (from the icon theme, the first name it has) + the percent, no name
test("icon: theme names to try per tool, then a Material icon when the theme has none", () => {
    assert.equal(U.icon("claude", n => n === "claude" ? "/i/claude.svg" : "").image, "/i/claude.svg");
    assert.equal(U.icon("antigravity", n => n === "antigravity" ? "/i/a.png" : "").image, "/i/a.png");
    const none = U.icon("codex", () => "");
    assert.equal(none.image, "");
    assert.ok(none.fallback.length > 0);
    assert.equal(U.icon("codex", n => n === "chatgpt" ? "/i/c.svg" : "").image, "/i/c.svg");   // (Codex is ChatGPT's: its icon)
});

// 6.161: `claude -p /usage` (JSON, its "result" text) — works with no terminal session (VS Code, Desktop)
test("parseClaudeUsage: the session and weekly lines of /usage, reset times in local time", () => {
    const now = new Date(2026, 11, 20, 7, 31).getTime();
    const out = { is_error: false, num_turns: 0, result: "You are currently using your subscription to power your Claude Code usage\n\n"
        + "Current session: 35% used · 4h 33m of 5h · resets Dec 20, 8am (Asia/Ho_Chi_Minh)\n"
        + "Current week (all models): 2% used · day 1 of 7 · resets Dec 27, 5am (Asia/Ho_Chi_Minh)\n"
        + "Current week (Sonnet only): 10% used · resets Dec 27, 5:30pm (Asia/Ho_Chi_Minh)\n\nWhat's contributing to your usage?\n  80%  Start fresh" };
    const u = U.parseClaudeUsage(out, now);
    assert.equal(u.tool, "claude");
    assert.deepEqual(u.windows.map(w => [w.kind, w.group, w.used]), [["5h", "", 35], ["week", "", 2], ["week", "Sonnet only", 10]]);
    assert.equal(u.windows[0].resetsAt, new Date(2026, 11, 20, 8, 0).getTime());
    assert.equal(u.windows[1].resetsAt, new Date(2026, 11, 27, 5, 0).getTime());
    assert.equal(u.windows[2].resetsAt, new Date(2026, 11, 27, 17, 30).getTime());
    // a reset in January seen in December is next year's; no date → today (or tomorrow when past)
    const jan = U.parseClaudeUsage({ result: "Current week (all models): 50% used · resets Jan 2, 12am (X)" }, now);
    assert.equal(jan.windows[0].resetsAt, new Date(2027, 0, 2, 0, 0).getTime());
    const today = U.parseClaudeUsage({ result: "Current session: 1% used · resets 12pm (X)" }, now);
    assert.equal(today.windows[0].resetsAt, new Date(2026, 11, 20, 12, 0).getTime());
    // an error, an API-key account (no limits), anything else → null
    assert.equal(U.parseClaudeUsage({ is_error: true, result: "Current session: 5% used" }, now), null);
    assert.equal(U.parseClaudeUsage({ result: "You are using an API key" }, now), null);
    assert.equal(U.parseClaudeUsage(null, now), null);
});

// 6.161: `codex app-server` → account/rateLimits/read — no session log needed
test("parseCodexServer: the primary / secondary windows of the JSON-RPC answer", () => {
    const line = { id: 2, result: { rateLimits: { limitId: "codex", primary: { usedPercent: 4, windowDurationMins: 300, resetsAt: sec(NOW + 3600e3) },
        secondary: { usedPercent: 71, windowDurationMins: 10080, resetsAt: sec(NOW + 86400e3) }, planType: "plus" } } };
    const u = U.parseCodexServer(line, NOW);
    assert.equal(u.tool, "codex");
    assert.deepEqual(u.windows.map(w => [w.id, w.kind, w.used, w.resetsAt]), [["primary", "5h", 4, NOW + 3600e3], ["secondary", "week", 71, NOW + 86400e3]]);
    assert.equal(U.parseCodexServer({ id: 2, error: { code: -32601, message: "no such method" } }, NOW), null);
    assert.equal(U.parseCodexServer({ id: 2, result: { rateLimits: null } }, NOW), null);
});

// AGENTS.md A.5 / A.6: before one agent hands work to another, its limits (the chip's sources) are checked
test("delegate: a window at the limit blocks; groups that partition (Antigravity) leave the others usable", () => {
    const w = (kind, group, used, resetsAt = NOW + 3600e3) => ({ id: kind + group, kind, group, used, resetsAt });
    // Codex: no groups
    assert.deepEqual(U.delegate({ tool: "codex", windows: [w("5h", "", 40), w("week", "", 60)] }, NOW).ok, true);
    const c = U.delegate({ tool: "codex", windows: [w("5h", "", 91), w("week", "", 60)] }, NOW);
    assert.equal(c.ok, false);
    assert.deepEqual(c.blocked.map(b => b.kind), ["5h"]);
    assert.equal(U.delegate({ tool: "codex", windows: [w("5h", "", 10), w("week", "", 95)] }, NOW).ok, false);
    assert.equal(U.delegate({ tool: "codex", windows: [w("5h", "", 10), w("week", "", 94)] }, NOW).ok, true);
    // a window past its reset is unused again
    assert.equal(U.delegate({ tool: "codex", windows: [w("5h", "", 99, NOW - 1)] }, NOW).ok, true);
    // Antigravity: every window in a group, groups are separate pools → usable if one group is
    const a = U.delegate({ tool: "antigravity", windows: [w("week", "Gemini Models", 96), w("5h", "Gemini Models", 2),
        w("week", "Claude and GPT models", 50), w("5h", "Claude and GPT models", 0)] }, NOW);
    assert.equal(a.ok, true);
    assert.deepEqual(a.usable, ["Claude and GPT models"]);
    assert.deepEqual(a.blocked.map(b => b.group), ["Gemini Models"]);
    assert.equal(U.delegate({ tool: "antigravity", windows: [w("week", "A", 96), w("week", "B", 99)] }, NOW).ok, false);
    // Claude Code: all-model windows plus a narrower one ("Sonnet only") → the narrower one only rules out its models
    const cl = U.delegate({ tool: "claude", windows: [w("5h", "", 30), w("week", "", 50), w("week", "Sonnet only", 97)] }, NOW);
    assert.equal(cl.ok, true);
    assert.deepEqual(cl.usable, []);
    assert.deepEqual(cl.blocked.map(b => b.group), ["Sonnet only"]);
    assert.equal(U.delegate({ tool: "claude", windows: [w("5h", "", 92), w("week", "Sonnet only", 10)] }, NOW).ok, false);
    // limits can be given; nothing known → null (the caller says "unknown", not "ok")
    assert.equal(U.delegate({ tool: "codex", windows: [w("5h", "", 60)] }, NOW, { "5h": 50, week: 95 }).ok, false);
    assert.equal(U.delegate(null, NOW), null);
});

test("ai-quota.js: a wrong tool is a usage error (1); a tool not installed is unknown (2), never 'ok'", () => {
    const { spawnSync } = require("node:child_process");
    const path = require("node:path");
    const js = path.join(__dirname, "..", "scripts", "ai-quota.js");
    assert.equal(spawnSync(process.execPath, [js, "bogus"]).status, 1);
    const r = spawnSync(process.execPath, [js, "codex", "--json"], { env: { PATH: "/nonexistent", HOME: "/nonexistent" }, encoding: "utf8" });
    assert.equal(r.status, 2);
    assert.deepEqual(JSON.parse(r.stdout), { tool: "codex", known: false, ok: null, usable: [], blocked: [], windows: [] });
});
