// Focus mode (5.54) shares this: Do not disturb + bar / dock hidden + a Pomodoro — the same enter /
// leave, and handOver() when one mode ends while the other is still on (focus* below).
// Game mode (bật tay): Do not disturb + keep the screen on + the performance power profile, and
// niri's animations off (the shell's own fragment sell-layout.kdl, lib/niriconf.js layoutKdl —
// the user's niri files are never written). services/GameMode.qml keeps { before, applied } in a
// state file so a shell that died mid-game still knows what to put back.

const KEYS = ["dnd", "caffeine", "profile"];

// cur: { dnd, caffeine, profile ("" = no power-profiles daemon) } · opts.performance: the machine
// offers the performance profile
function enter(cur, opts) {
    const before = { dnd: !!cur.dnd, caffeine: !!cur.caffeine, profile: String(cur.profile || "") };
    const applied = { dnd: true, caffeine: true, profile: opts && opts.performance ? "performance" : before.profile };
    return { before, applied, auto: !!(opts && opts.auto) };   // auto: turned on by the auto rule (5.55)
}

// What to set when leaving: only what still is as game mode left it (a change the user made
// meanwhile stays theirs).
function leave(state, cur, keys) {
    const out = {};
    for (const k of keys || KEYS) if (cur[k] === state.applied[k]) out[k] = state.before[k];
    return out;
}

// ── auto game mode (5.55): config gameMode.auto "off" | "fullscreen" | "apps", gameMode.apps ──
const DEFAULT_GAME_APPS = ["steam_app_*", "gamescope"];
const AUTO_MODES = ["off", "fullscreen", "apps"];
function autoSettings(cfg) {
    const c = cfg || {};
    const apps = Array.isArray(c.apps) ? c.apps.filter(a => typeof a === "string" && a.trim()).map(a => a.trim()) : DEFAULT_GAME_APPS;
    return { mode: AUTO_MODES.indexOf(c.auto) >= 0 ? c.auto : "off", apps };
}
// app id against patterns: * any run, ? one character, the whole id, any case
function matchApp(appId, globs) {
    const id = String(appId || "");
    if (!id) return false;
    return (globs || []).some(g => new RegExp("^" + String(g).replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$", "i").test(id));
}
// in: { fullscreen: the focused window covers its screen, appIds: every open window's app id }
function autoWanted(input, set) {
    const i = input || {};
    if (set.mode === "fullscreen") return !!i.fullscreen;
    if (set.mode === "apps") return (i.appIds || []).some(a => matchApp(a, set.apps));
    return false;
}
// one step of the auto rule (after the settle delay): { want, active, auto (on by this rule),
// suppressed (the user turned it off while wanted) } → { action: "start" | "stop" | null, suppressed }
function autoStep(s) {
    if (!s.want) return { action: s.active && s.auto ? "stop" : null, suppressed: false };
    if (s.suppressed || s.active) return { action: null, suppressed: !!s.suppressed };
    return { action: "start", suppressed: false };
}

// ── focus mode (5.54) ──
const FOCUS_KEYS = ["dnd"];
// timer.focus config → { hideBars, pomodoro, endWithPomodoro } (only false switches one off)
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
// One mode ends while the other (game ↔ focus) is on: a key both set stays as it is now, and the
// other mode takes over what it was before this one began — so the last one to end puts it back.
// → { restore: what to set now, other: the other mode's state to keep (a copy) }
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
