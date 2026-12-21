const KEYS = ["dnd", "caffeine", "profile"];

function enter(cur, opts) {
    const before = { dnd: !!cur.dnd, caffeine: !!cur.caffeine, profile: String(cur.profile || "") };
    const applied = { dnd: true, caffeine: true, profile: opts && opts.performance ? "performance" : before.profile };
    return { before, applied, auto: !!(opts && opts.auto) };
}

function leave(state, cur, keys) {
    const out = {};
    for (const k of keys || KEYS) if (cur[k] === state.applied[k]) out[k] = state.before[k];
    return out;
}

const DEFAULT_GAME_APPS = ["steam_app_*", "gamescope"];
const AUTO_MODES = ["off", "fullscreen", "apps"];
function autoSettings(cfg) {
    const c = cfg || {};
    const apps = Array.isArray(c.apps) ? c.apps.filter(a => typeof a === "string" && a.trim()).map(a => a.trim()) : DEFAULT_GAME_APPS;
    return { mode: AUTO_MODES.indexOf(c.auto) >= 0 ? c.auto : "off", apps };
}
function matchApp(appId, globs) {
    const id = String(appId || "");
    if (!id) return false;
    return (globs || []).some(g => new RegExp("^" + String(g).replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$", "i").test(id));
}
function autoWanted(input, set) {
    const i = input || {};
    if (set.mode === "fullscreen") return !!i.fullscreen;
    if (set.mode === "apps") return (i.appIds || []).some(a => matchApp(a, set.apps));
    return false;
}
function autoStep(s) {
    if (!s.want) return { action: s.active && s.auto ? "stop" : null, suppressed: false };
    if (s.suppressed || s.active) return { action: null, suppressed: !!s.suppressed };
    return { action: "start", suppressed: false };
}

const FOCUS_KEYS = ["dnd"];
function focusSettings(cfg) {
    const c = cfg || {};
    return { hideBars: c.hideBars !== false, pomodoro: c.pomodoro !== false, endWithPomodoro: c.endWithPomodoro !== false };
}
function focusEnter(cur, cfg) {
    return Object.assign({ before: { dnd: !!(cur && cur.dnd) }, applied: { dnd: true } }, focusSettings(cfg));
}
function focusLeave(state, cur) { return leave(state, cur, FOCUS_KEYS); }
function focusParse(text) {
    try {
        const o = JSON.parse(String(text));
        const ok = x => !!x && typeof x.dnd === "boolean";
        if (!o || !ok(o.before) || !ok(o.applied) || typeof o.hideBars !== "boolean") return null;
        return Object.assign({ before: { dnd: o.before.dnd }, applied: { dnd: o.applied.dnd } }, focusSettings(o));
    } catch (e) { return null; }
}
function handOver(leaving, other, cur) {
    const restore = leave(leaving, cur, Object.keys(leaving.applied));
    if (!other) return { restore, other: null };
    const o = { before: Object.assign({}, other.before), applied: Object.assign({}, other.applied) };
    for (const k of Object.keys(leaving.applied))
        if (k in o.applied && k in restore) { o.before[k] = leaving.before[k]; delete restore[k]; }
    return { restore, other: Object.assign({}, other, o) };
}

function _valid(o) {
    return !!o && typeof o.dnd === "boolean" && typeof o.caffeine === "boolean" && typeof o.profile === "string";
}
function serialize(state) { return JSON.stringify(state) + "\n"; }
function parse(text) {
    try {
        const o = JSON.parse(String(text));
        return o && _valid(o.before) && _valid(o.applied) ? { before: o.before, applied: o.applied, auto: o.auto === true } : null;
    } catch (e) { return null; }
}

if (typeof module !== "undefined") module.exports = { enter, leave, serialize, parse, focusSettings, focusEnter, focusLeave, focusParse, handOver, DEFAULT_GAME_APPS, autoSettings, matchApp, autoWanted, autoStep };
