const PRESETS = [15, 30, 45, 60];
const FADE = 10;
const MAX_MINUTES = 24 * 60;
const TRACK_END = 0.4;
const NATURAL_END = 3;
const STALE = 5 * 60 * 1000;

function plan(minutes, now) {
    const m = Number(minutes);
    if (!(m > 0) || m > MAX_MINUTES) return null;
    return { mode: "time", endsAt: now + Math.round(m * 60000) };
}

function _trackLeft(t) {
    return Math.max(0, (t.length - t.position) / (t.rate > 0 ? t.rate : 1));
}

function trackPlan(t) {
    if (!t || !(t.length > 0)) return null;
    return { mode: "track", key: t.key, track: t.track, left: _trackLeft(t) };
}

function step(p, now, t) {
    if (p.mode === "time") {
        const left = Math.max(0, (p.endsAt - now) / 1000);
        return { left: left, fade: left > 0 && left <= FADE, fire: left <= 0, plan: p };
    }
    if (!t) return { left: 0, fade: false, fire: false, plan: null };
    if (t.track !== p.track) {
        if (p.left <= NATURAL_END) return { left: 0, fade: false, fire: true, plan: p };
        const next = trackPlan(t);
        return { left: next ? next.left : 0, fade: false, fire: false, plan: next };
    }
    if (!(t.length > 0)) return { left: p.left, fade: false, fire: false, plan: p };
    const left = _trackLeft(t), fire = t.playing && left <= TRACK_END;
    return { left: left, fade: t.playing && !fire && left <= FADE, fire: fire, plan: { mode: "track", key: p.key, track: p.track, left: left } };
}

function volumeAt(volume, left) {
    return volume * Math.max(0, Math.min(1, left / FADE));
}

function nextTick(s, watched, mode) {
    if (s.fade) return Math.max(50, Math.min(250, Math.round(s.left * 1000)));
    const most = watched ? 1000 : mode === "track" ? 5000 : 60000;
    const toFade = Math.round((s.left - FADE) * 1000);
    return toFade > 0 ? Math.max(50, Math.min(most, toFade)) : most;
}

function restore(o, now) {
    if (!o || o.mode !== "time" || !isFinite(o.endsAt)) return null;
    if (now - o.endsAt > STALE || o.endsAt - now > MAX_MINUTES * 60000) return null;
    return { mode: "time", endsAt: o.endsAt };
}

if (typeof module !== "undefined") module.exports = { PRESETS, FADE, plan, trackPlan, step, volumeAt, nextTick, restore };
