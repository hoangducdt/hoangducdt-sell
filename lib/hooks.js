const EVENTS = ["startup", "wallpaper", "lock", "unlock", "power", "battery", "wifi", "sleep", "wake"];

function varName(k) { return "SELL_" + String(k).toUpperCase().replace(/[^A-Z0-9]+/g, "_"); }

function plan(hooks, event, vars) {
    if (EVENTS.indexOf(event) < 0 || !hooks || typeof hooks[event] !== "string") return null;
    const cmd = hooks[event].trim();
    if (!cmd) return null;
    const environment = { SELL_EVENT: event };
    for (const k of Object.keys(vars || {})) {
        const v = vars[k];
        environment[varName(k)] = v === null || v === undefined ? "" : String(v);
    }
    return { command: ["sh", "-c", cmd], environment };
}

const MAX_IDLE = 8;
function idleList(list) {
    const out = [];
    for (const e of Array.isArray(list) ? list : []) {
        if (!e || typeof e !== "object") continue;
        const m = Number(e.minutes);
        if (!Number.isInteger(m) || m < 1 || m > 600 || out.some(x => x.minutes === m)) continue;
        const run = typeof e.run === "string" ? e.run.trim() : "", resume = typeof e.resume === "string" ? e.resume.trim() : "";
        if (!run && !resume) continue;
        out.push({ minutes: m, run, resume });
        if (out.length >= MAX_IDLE) break;
    }
    return out.sort((a, b) => a.minutes - b.minutes);
}
function idlePlan(e, idle) {
    const cmd = e && (idle ? e.run : e.resume);
    if (!cmd) return null;
    return { command: ["sh", "-c", cmd], environment: { SELL_EVENT: idle ? "idle" : "active", SELL_MINUTES: String(e.minutes) } };
}

if (typeof module !== "undefined") module.exports = { EVENTS, plan, MAX_IDLE, idleList, idlePlan };
