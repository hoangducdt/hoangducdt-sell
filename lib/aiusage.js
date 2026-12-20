// 6.139: AI usage limits (docs/6.139-ai-usage.md) — Codex, Antigravity and Claude Code read into one
// shape: { tool, windows: [{ id, kind: "5h" | "week" | "<n>m", group, used: 0–100, resetsAt: ms (0 =
// unknown) }], at }. Nothing here reads keys or tokens: Codex's own session log or `codex app-server`,
// `agy usage --json`, `claude -p /usage` and the JSON Claude Code hands its statusline command (6.139.2,
// 6.161 — scripts/ai-usage-probe.sh).

function _num(v) { const n = Number(v); return isFinite(n) ? n : null; }
// a reset time: epoch seconds or ms, or an ISO date; 0 = unknown
function _when(v) {
    if (typeof v === "number" && isFinite(v) && v > 0) return v < 1e12 ? v * 1000 : v;
    if (typeof v === "string" && v) { const t = Date.parse(v); return isFinite(t) ? t : 0; }
    return 0;
}
function _kindOfMinutes(m) { return m === 300 ? "5h" : m === 10080 ? "week" : m + "m"; }

// One line of a Codex session log (rollout-*.jsonl) with rate_limits, or null
function parseCodex(line, now) {
    let o;
    try { o = JSON.parse(line); } catch (e) { return null; }
    const rl = (o && o.payload && o.payload.rate_limits) || (o && o.rate_limits);
    if (!rl || typeof rl !== "object") return null;
    const windows = [];
    for (const key of ["primary", "secondary"]) {
        const w = rl[key];
        const used = w ? _num(w.used_percent) : null;
        if (used === null) continue;
        const mins = _num(w.window_minutes);
        windows.push({ id: key, kind: mins ? _kindOfMinutes(mins) : key, group: "", used, resetsAt: _when(w.resets_at) });
    }
    return windows.length ? { tool: "codex", windows, at: now } : null;
}

// `agy usage --json`, or null
function parseAgy(o, now) {
    const groups = o && o.status === "SUCCESS" && o.command && o.command.data && o.command.data.groups;
    if (!Array.isArray(groups)) return null;
    const windows = [];
    for (const g of groups) for (const b of (g && g.buckets) || []) {
        const rem = _num(b.remaining_fraction);
        if (rem === null) continue;
        const kind = b.window === "5h" ? "5h" : b.window === "weekly" ? "week" : String(b.window || b.id || "");
        windows.push({ id: String(b.id || kind), kind, group: String(g.name || ""), used: Math.max(0, Math.min(100, (1 - rem) * 100)), resetsAt: _when(b.reset_time) });
    }
    return windows.length ? { tool: "antigravity", windows, at: now } : null;
}

// The JSON Claude Code gives its statusline command (its rate_limits), or null
function parseClaude(o, now) {
    const rl = o && o.rate_limits;
    if (!rl || typeof rl !== "object") return null;
    const windows = [];
    for (const key of Object.keys(rl)) {
        const w = rl[key], used = w ? _num(w.used_percentage) : null;
        if (used === null) continue;   // (spend_limit: dollars, not a window)
        const m = /^(five_hour|seven_day)(?:_(.+))?$/.exec(key);
        windows.push({ id: key, kind: m ? (m[1] === "five_hour" ? "5h" : "week") : key, group: m && m[2] ? m[2] : "", used, resetsAt: _when(w.resets_at) });
    }
    return windows.length ? { tool: "claude", windows, at: now } : null;
}

// `claude -p /usage --output-format json` (6.161: no terminal session needed), or null. Its "result" is the
// /usage text: "Current session: 35% used · … · resets Dec 20, 8am (Zone)", "Current week (all models): …",
// "Current week (Sonnet only): …"; reset times are local (the zone named is the machine's).
const _MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
function _clockReset(txt, now) {
    const m = /resets\s+(?:([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i.exec(txt);
    if (!m) return 0;
    let h = Number(m[3]) % 12;
    if (m[5].toLowerCase() === "pm") h += 12;
    const min = Number(m[4] || 0), d = new Date(now);
    if (m[1]) {
        const mon = _MON[m[1].toLowerCase()];
        if (mon === undefined) return 0;
        let t = new Date(d.getFullYear(), mon, Number(m[2]), h, min).getTime();
        if (t < now - 43200e3) t = new Date(d.getFullYear() + 1, mon, Number(m[2]), h, min).getTime(); // (Jan seen in Dec)
        return t;
    }
    let t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, min).getTime();
    if (t <= now) t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, h, min).getTime();
    return t;
}
function parseClaudeUsage(o, now) {
    if (!o || o.is_error || typeof o.result !== "string") return null;
    const windows = [];
    for (const line of o.result.split("\n")) {
        const m = /^\s*Current\s+(session|week)(?:\s*\(([^)]*)\))?\s*:\s*(\d+(?:\.\d+)?)%\s*used/i.exec(line);
        if (!m) continue;
        const kind = m[1].toLowerCase() === "session" ? "5h" : "week";
        const group = m[2] && !/^all models$/i.test(m[2].trim()) ? m[2].trim() : "";
        windows.push({ id: kind + (group ? "_" + group : ""), kind, group, used: Math.min(100, Number(m[3])), resetsAt: _clockReset(line, now) });
    }
    return windows.length ? { tool: "claude", windows, at: now } : null;
}

// `codex app-server`'s answer to account/rateLimits/read (6.161: no session log needed), or null
function parseCodexServer(o, now) {
    const rl = o && o.result && o.result.rateLimits;
    if (!rl || typeof rl !== "object") return null;
    const windows = [];
    for (const key of ["primary", "secondary"]) {
        const w = rl[key], used = w ? _num(w.usedPercent) : null;
        if (used === null) continue;
        const mins = _num(w.windowDurationMins);
        windows.push({ id: key, kind: mins ? _kindOfMinutes(mins) : key, group: "", used, resetsAt: _when(w.resetsAt) });
    }
    return windows.length ? { tool: "codex", windows, at: now } : null;
}

// The same usage now: a window past its reset time is unused
function fresh(u, now) {
    if (!u) return null;
    return Object.assign({}, u, { windows: u.windows.map(w => (w.resetsAt > 0 && w.resetsAt <= now ? Object.assign({}, w, { used: 0 }) : w)) });
}

const ORDER = { "5h": 0, week: 1 };
// For a chip: the tightest window (its percent, kind, level) and the windows in order
function summary(u, now) {
    const f = fresh(u, now);
    if (!f || !f.windows.length) return null;
    const windows = f.windows.slice().sort((a, b) => ((ORDER[a.kind] ?? 2) - (ORDER[b.kind] ?? 2)) || a.group.localeCompare(b.group));
    let top = windows[0];
    for (const w of windows) if (w.used > top.used) top = w;
    const pct = Math.round(top.used);
    return { top: pct, topKind: top.kind, topGroup: top.group, level: pct >= 90 ? "high" : pct >= 70 ? "warn" : "ok", windows };
}

// AGENTS.md A.5 / A.6: may one agent hand work to this tool now? A window at its limit (5h ≥ 90 %, week ≥ 95 %
// unless given) blocks. Windows with no group hold every model: one at the limit blocks the tool, a grouped one
// then only rules out its models (Claude Code "Sonnet only"). With no such windows (Antigravity) the groups are
// separate pools: the tool is usable while one group is. → { ok, usable: groups still free, blocked: windows },
// or null when nothing is known.
const DELEGATE_MAX = { "5h": 90, week: 95 };
function delegate(u, now, max) {
    const f = fresh(u, now);
    if (!f || !f.windows.length) return null;
    const lim = max || DELEGATE_MAX;
    const over = w => w.used >= (lim[w.kind] ?? lim["5h"]);
    const common = f.windows.filter(w => !w.group);
    const groups = [];
    for (const w of f.windows) if (w.group && !groups.includes(w.group)) groups.push(w.group);
    const usable = groups.filter(g => !f.windows.some(w => w.group === g && over(w)));
    const ok = common.length ? !common.some(over) : usable.length > 0;
    return { ok, usable, blocked: f.windows.filter(over).map(w => ({ kind: w.kind, group: w.group, used: Math.round(w.used), resetsAt: w.resetsAt })) };
}

// Time until a reset (ms since epoch), rounded up to the minute: { d, h, m }; null when unknown or past
function left(resetsAt, now) {
    if (!(resetsAt > now)) return null;
    const mins = Math.ceil((resetsAt - now) / 60000);
    return { d: Math.floor(mins / 1440), h: Math.floor(mins % 1440 / 60), m: mins % 60 };
}

// The chips to show, in order: installed (have: claude / codex / agy), switched on (aiUsage.<tool>,
// on unless false) and with numbers (state: tool → summary or null) — or listed in `keep` (6.155.2: Claude
// Code, whose numbers need its statusline hook: the chip says how to connect it)
const TOOLS = [["claude", "claude"], ["codex", "codex"], ["antigravity", "agy"]];
// the chips shown without numbers yet (the drawer says how they come): Claude Code (its statusline hook),
// Codex (its first session writes them)
const KEEP = ["claude", "codex"];
function shown(state, have, on, keep) {
    return TOOLS.filter(([t, cmd]) => !!(have && have[cmd]) && !(on && on[t] === false)
        && (!!(state && state[t]) || (Array.isArray(keep) && keep.includes(t)))).map(([t]) => t);
}

// The chip's icon: the maker's, from the icon theme (find: name → file or ""; the first name it has),
// else a Material icon — { image, fallback }
const ICONS = {
    claude: [["claude", "claude-desktop", "com.anthropic.claude"], "auto_awesome"],
    codex: [["chatgpt", "codex", "openai-codex", "openai"], "terminal"],
    antigravity: [["antigravity", "google-antigravity"], "rocket_launch"],
};
function icon(tool, find) {
    const [names, fallback] = ICONS[tool] || [[], "data_usage"];
    for (const n of names) { const f = find(n); if (f) return { image: f, fallback }; }
    return { image: "", fallback };
}

if (typeof module !== "undefined") module.exports = { parseCodex, parseAgy, parseClaude, parseClaudeUsage, parseCodexServer, fresh, summary, delegate, DELEGATE_MAX, left, shown, KEEP, icon };
