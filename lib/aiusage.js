// 6.139: AI usage limits (docs/6.139-ai-usage.md) — Codex, Antigravity and Claude Code read into one
// shape: { tool, windows: [{ id, kind: "5h" | "week" | "<n>m", group, used: 0–100, resetsAt: ms (0 =
// unknown) }], at }. Nothing here reads keys or tokens: Codex's own session log, `agy usage --json`, and
// the JSON Claude Code hands its statusline command (6.139.2).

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

if (typeof module !== "undefined") module.exports = { parseCodex, parseAgy, parseClaude, fresh, summary, left, shown, KEEP, icon };
