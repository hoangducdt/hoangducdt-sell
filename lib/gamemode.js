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
    return { before, applied };
}

// What to set when leaving: only what still is as game mode left it (a change the user made
// meanwhile stays theirs).
function leave(state, cur) {
    const out = {};
    for (const k of KEYS) if (cur[k] === state.applied[k]) out[k] = state.before[k];
    return out;
}

function _valid(o) {
    return !!o && typeof o.dnd === "boolean" && typeof o.caffeine === "boolean" && typeof o.profile === "string";
}
function serialize(state) { return JSON.stringify(state) + "\n"; }
function parse(text) {
    try {
        const o = JSON.parse(String(text));
        return o && _valid(o.before) && _valid(o.applied) ? { before: o.before, applied: o.applied } : null;
    } catch (e) { return null; }
}

if (typeof module !== "undefined") module.exports = { enter, leave, serialize, parse };
