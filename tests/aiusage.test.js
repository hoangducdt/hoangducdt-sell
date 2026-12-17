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
    const timers = [...src.matchAll(/Timer \{[^{}]*running:([^\n;]*)[^{}]*onTriggered:[^\n]*(agyProc|codexProc)/g)];
    assert.equal(timers.length, 2, "the agy and codex timers");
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
