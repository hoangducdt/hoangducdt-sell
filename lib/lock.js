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

if (typeof module !== "undefined") module.exports = { failDelay, videoPlay, fprintStep, fieldState, waitProgress, FP0, FP_MAX };
