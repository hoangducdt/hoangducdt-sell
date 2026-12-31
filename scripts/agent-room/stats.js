"use strict";
const path = require("node:path"), { execFile } = require("node:child_process");
const { USER, messages, activity } = require("./room.js");
const { usageGroup, limitsOf } = require("./agents.js");

const QUOTA = path.join(__dirname, "..", "ai-quota.js");
const FRESH_MS = 300000, HOUR_MS = 3600000;

const ask = kind => new Promise(resolve => {
    execFile(process.execPath, [QUOTA, kind, "--json"], { encoding: "utf8", timeout: 90000 }, (_, out) => { try { resolve(JSON.parse(out)); } catch { resolve(null); } });
});

function usageCache(read = ask) {
    const kept = new Map();
    return kind => {
        const now = Date.now(), old = kept.get(kind);
        if (old && now - old.at < FRESH_MS && !old.resets.some(t => t > old.at && t <= now)) return old.usage;
        const entry = { at: now, resets: [], usage: read(kind).catch(() => null) };
        entry.usage.then(u => { entry.resets = (u?.windows ?? []).map(w => w.resetsAt).filter(Boolean); });
        kept.set(kind, entry);
        return entry.usage;
    };
}

function quotaOf(usage, party) {
    if (!usage?.known) return [];
    return usage.windows.filter(w => usageGroup(party).test(w.group ?? "")).map(w => ({ kind: w.kind, used: Math.min(100, Math.round(w.used)), resetsAt: w.resetsAt || 0 }))
        .sort((a, b) => (a.kind === "week") - (b.kind === "week"));
}

async function stats({ dir, cfg, waker, viewers = 0 }, usage) {
    const all = messages(dir), now = Date.now();
    const tools = Object.entries(cfg.parties).map(([who, p]) => [who, p, p.kind === "external" ? p.tool : p.kind]);
    const parties = await Promise.all(tools.map(async ([who, p, tool]) => {
        const own = all.filter(m => m.who === who), last = own.at(-1), outside = p.kind === "external", told = outside ? activity(dir, who) : null;
        const s = outside ? { state: told?.text ? "working" : "external", text: told?.text ?? "", at: told?.at ?? 0 } : waker.status[who];
        return {
            who, outside, tool: tool ?? "", model: p.model ?? "", effort: outside ? "" : p.effort,
            state: s.state, text: s.text ?? "", at: s.at ?? 0,
            seenAt: outside ? Math.max(told?.at ?? 0, last?.at ?? 0) : 0,
            turns: outside ? null : waker.state[who].calls.filter(t => now - t < HOUR_MS).length, maxTurns: cfg.maxTurnsPerHour, limits: outside ? null : limitsOf(p),
            count: own.length, last: last ? { n: last.n, at: last.at } : null,
            quota: tool ? quotaOf(await usage(tool), { ...p, kind: tool }) : [],
            shared: Boolean(tool) && tools.filter(([, , t]) => t === tool).length > 1,
        };
    }));
    const mine = all.filter(m => m.who === USER);
    return { at: now, parties, user: { viewers, count: mine.length, last: mine.length ? { n: mine.at(-1).n, at: mine.at(-1).at } : null } };
}

module.exports = { stats, usageCache, quotaOf };
