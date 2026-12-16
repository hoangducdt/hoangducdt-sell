// Lock screen: the wait after repeated wrong passwords (layout: sddm/hoangducdt/layout.js).
function failDelay(fails) {
    return fails < 3 ? 0 : Math.min(60, (fails - 2) * 5);
}

// Which video a lock surface plays: "scaled" (the copy at the screen's size, on the lock screen and
// its preview), "clip" (Settings' small picture, while Settings is open) or "" (none). Nothing while
// the surface is not on screen or not laid out yet: the hidden preview window is 0×0, and a copy
// "at 0×0" meant the original file, decoded unseen.
function videoPlay(o) {
    if (o.kind !== "video" || !o.shown) return "";
    if (o.interactive) return o.w > 0 && o.h > 0 ? "scaled" : "";
    return o.settingsOpen ? "clip" : "";
}

// The fingerprint scan next to the password: st = { run: scanning now, misses: runs that ended without a
// match since the lock / wake, note: "" | "nomatch" | "idle" (timed out, device busy or gone) | "limit" };
// ev = lock | wake | retry (the user taps the fingerprint) | nomatch | error | unlock;
// o = { enabled: idle.lockFingerprint, enrolled }. A scan starts by itself only on lock and on wake; after a
// miss it waits for a tap, and after FP_MAX misses only the password is left until the next lock. A wake
// scans again but keeps the count (suspend / resume must not hand out fresh tries).
// (pam_fprintd itself allows max-tries=3 touches per run: assets/pam/sell-fprint.)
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

// The password field's look (6.69), most urgent first: "busy" (PAM is checking), "wait" (the fail
// delay runs), "error" (the last try failed and nothing is typed yet), "caps" (Caps Lock on), "focus", "idle".
// o = { busy, waitLeft (s), error, caps, focus }.
function fieldState(o) {
    const s = o || {};
    if (s.busy) return "busy";
    if (s.waitLeft > 0) return "wait";
    if (s.error) return "error";
    if (s.caps) return "caps";
    return s.focus ? "focus" : "idle";
}

// The share of the fail delay still left (1 → 0), for the bar under the field: until/total/now in ms.
function waitProgress(until, total, now) {
    if (!(total > 0)) return 0;
    return Math.max(0, Math.min(1, (until - now) / total));
}

// 6.89 (lockScreen.screenshot): each screen shot just before locking, blurred behind the lock screen.
// Files `<base>-<stamp>-<output>.ppm` in the runtime dir (0600), half size (blurred anyway; fast to
// write and read); the last lock's removed before new ones are taken, all of them after unlocking.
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

// 6.128: the grace after a lock that came by itself (idle): input unlocks without the password until
// then. A lock asked for (shortcut, menu, loginctl), before sleep or after waking has none.
const GRACE_MAX = 60;
const GRACE_CHOICES = [0, 5, 10, 30, 60];
function graceUntil(reason, lockedAt, seconds) {
    const s = Number(seconds);
    if (reason !== "idle" || !isFinite(s) || s <= 0) return 0;
    return lockedAt + Math.min(s, GRACE_MAX) * 1000;
}
function graceLeft(until, now) { return until > now ? Math.ceil((until - now) / 1000) : 0; }
// the pointer where the lock first saw it, and now: a move of more than 12 px counts
function graceMoved(from, to) {
    if (!from || !to) return false;
    return Math.abs(to.x - from.x) + Math.abs(to.y - from.y) > 12;
}

if (typeof module !== "undefined") module.exports = { GRACE_MAX, GRACE_CHOICES, graceUntil, graceLeft, graceMoved, shotFile, shotArgv, shotCleanArgv, failDelay, videoPlay, fprintStep, fieldState, waitProgress, FP0, FP_MAX };
