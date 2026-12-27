function failDelay(fails) {
    return fails < 3 ? 0 : Math.min(60, (fails - 2) * 5);
}

function videoPlay(o) {
    if (o.kind !== "video" || !o.shown) return "";
    if (o.interactive) return o.w > 0 && o.h > 0 ? "scaled" : "";
    return o.settingsOpen ? "clip" : "";
}

const FP0 = { run: false, misses: 0, note: "" };
const FP_MAX = 3;
function fprintStep(st, ev, o) {
    const s = st || FP0, can = !!(o && o.enabled && o.enrolled);
    switch (ev) {
    case "lock": return can ? { run: true, misses: 0, note: "" } : FP0;
    case "wake":
        if (!can) return { run: false, misses: s.misses, note: "" };
        return s.misses >= FP_MAX ? { run: false, misses: s.misses, note: "limit" } : { run: true, misses: s.misses, note: "" };
    case "retry":
        if (s.run || !can) return s;
        return s.misses >= FP_MAX ? { run: false, misses: s.misses, note: "limit" } : { run: true, misses: s.misses, note: "" };
    case "nomatch": return { run: false, misses: s.misses + 1, note: "nomatch" };
    case "error": return { run: false, misses: s.misses, note: "idle" };
    case "unlock": return FP0;
    }
    return s;
}

function fieldState(o) {
    const s = o || {};
    if (s.busy) return "busy";
    if (s.waitLeft > 0) return "wait";
    if (s.error) return "error";
    if (s.caps) return "caps";
    return s.focus ? "focus" : "idle";
}

function waitProgress(until, total, now) {
    if (!(total > 0)) return 0;
    return Math.max(0, Math.min(1, (until - now) / total));
}

function shotFile(base, stamp, output) {
    if (!base || !output || !(stamp > 0)) return "";
    return base + "-" + stamp + "-" + String(output).replace(/[^A-Za-z0-9._-]/g, "_") + ".ppm";
}
function shotArgv(base, stamp, outputs) {
    const pairs = [];
    for (const o of outputs || []) { const f = shotFile(base, stamp, o); if (f) pairs.push(String(o), f); }
    return ["sh", "-c", 'umask 077; b="$1"; shift; rm -f -- "$b"-*.ppm; '
        + 'while [ $# -ge 2 ]; do grim -s 0.5 -t ppm -o "$1" "$2" & shift 2; done; wait', "sh", base].concat(pairs);
}
function shotCleanArgv(base) {
    return ["sh", "-c", 'rm -f -- "$1"-*.ppm', "sh", base];
}

const GRACE_MAX = 60;
const GRACE_CHOICES = [0, 5, 10, 30, 60];
function graceUntil(reason, lockedAt, seconds) {
    const s = Number(seconds);
    if (reason !== "idle" || !isFinite(s) || s <= 0) return 0;
    return lockedAt + Math.min(s, GRACE_MAX) * 1000;
}
function graceLeft(until, now) { return until > now ? Math.ceil((until - now) / 1000) : 0; }
function graceMoved(from, to) {
    if (!from || !to) return false;
    return Math.abs(to.x - from.x) + Math.abs(to.y - from.y) > 12;
}

function riseOver(top, height, free) { return Math.max(0, Math.min(top - 8, top + height + 16 - free)); }

const MARK_AGE = 10;
function uptime(text) { const n = parseFloat(String(text || "").split(" ")[0]); return isFinite(n) && n > 0 ? n : 0; }
function signedInAgain(mark, lockedAt, now) {
    const at = /^\d+\.\d\d\s*$/.test(String(mark || "")) ? parseFloat(mark) : 0;
    return at > 0 && lockedAt > 0 && at > lockedAt && at <= now + 0.02 && now - at <= MARK_AGE;
}
function markPath(id) { return /^[A-Za-z0-9]+$/.test(String(id || "")) ? "/run/sell-login-unlock/" + id : ""; }

if (typeof module !== "undefined") module.exports = { GRACE_MAX, GRACE_CHOICES, graceUntil, graceLeft, graceMoved, shotFile, shotArgv, shotCleanArgv, failDelay, videoPlay, fprintStep, fieldState, waitProgress, FP0, FP_MAX, uptime, signedInAgain, markPath, riseOver };
