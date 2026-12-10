// Pomodoro on the countdown timer (5.45): focus → short break, every `every`-th focus → long break.
// state { phase: "focus" | "short" | "long", round (1…every) }; minutes from the settings.

const DEF = { focus: 25, short: 5, long: 15, every: 4 };

function settings(o) {
    const n = (v, lo, hi, d) => { const x = Math.round(Number(v)); return isFinite(x) && x >= lo ? Math.min(hi, x) : d; };
    o = o || {};
    return { focus: n(o.focus, 1, 180, DEF.focus), short: n(o.short, 1, 60, DEF.short), long: n(o.long, 1, 120, DEF.long), every: n(o.every, 2, 12, DEF.every) };
}

function first() { return { phase: "focus", round: 1 }; }

// the phase after `s`
function next(s, o) {
    const c = settings(o);
    if (!s || s.phase !== "focus") return { phase: "focus", round: s && s.phase === "short" ? s.round + 1 : 1 };
    return { phase: s.round >= c.every ? "long" : "short", round: s.round };
}

function seconds(s, o) { return settings(o)[s.phase] * 60; }

if (typeof module !== "undefined") module.exports = { DEF, settings, first, next, seconds };
