// Power timer: one scheduled action (shut down, restart, lock, sleep) after N minutes.
// An absolute end time, so it stays right across a suspend; warns 60 s before (not for lock);
// a plan overdue by more than MISS_AFTER (the machine slept through it, the shell was off) is
// dropped instead of shutting the machine down out of the blue.

const ACTIONS = [
    { id: "poweroff", label: "Tắt máy", icon: "power_settings_new" },
    { id: "reboot", label: "Khởi động lại", icon: "restart_alt" },
    { id: "lock", label: "Khoá màn hình", icon: "lock" },
    { id: "suspend", label: "Ngủ", icon: "bedtime" }
];
const WARN_BEFORE = 60;            // s
const MISS_AFTER = 5 * 60;         // s
const MAX_MINUTES = 24 * 60;
const PRESETS = [15, 30, 45, 60, 90, 120];

function _known(id) {
    return ACTIONS.some(a => a.id === id);
}
// { action, endsAt (ms), total (s) } or null
function plan(action, minutes, now) {
    const m = Number(minutes);
    if (!_known(action) || !(m > 0) || m > MAX_MINUTES) return null;
    return { action: action, endsAt: now + Math.round(m * 60) * 1000, total: Math.round(m * 60) };
}
// Minutes from `now` (ms) to the next local clock time `clockMin` (minutes after midnight, e.g.
// lib/datefmt.js parseClock): today, or tomorrow if that time is now or already past; null if invalid
function minutesUntil(clockMin, now) {
    if (clockMin === null || clockMin === undefined || !(clockMin >= 0) || clockMin >= 24 * 60) return null;
    const d = new Date(now), t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(clockMin / 60), clockMin % 60);
    if (t.getTime() <= now) t.setDate(t.getDate() + 1);
    return (t.getTime() - now) / 60000;
}
// Pause: { action, total, paused: true, left (s) } — no end time, so nothing fires while paused
function pause(p, now) {
    if (!p || p.paused) return p;
    return { action: p.action, total: p.total, paused: true, left: Math.max(1, Math.ceil((p.endsAt - now) / 1000)) };
}
function resume(p, now) {
    if (!p || !p.paused) return p;
    return { action: p.action, endsAt: now + p.left * 1000, total: p.total };
}
// One beat: { remaining (s), warn (show the 60 s warning now), fire, missed? }
function step(p, now, warned) {
    if (!p) return null;
    if (p.paused) return { remaining: p.left, warn: false, fire: false };
    const left = (p.endsAt - now) / 1000;
    if (left <= 0) {
        if (-left > MISS_AFTER) return { remaining: 0, warn: false, fire: false, missed: true };
        return { remaining: 0, warn: false, fire: true };
    }
    return { remaining: Math.ceil(left), warn: !warned && p.action !== "lock" && left <= WARN_BEFORE, fire: false };
}
// A plan read back from the state file (anything malformed: none)
function restore(o) {
    if (o && o.paused === true)
        return _known(o.action) && o.left > 0 && o.total > 0 ? { action: o.action, total: o.total, paused: true, left: o.left } : null;
    if (!o || !_known(o.action) || typeof o.endsAt !== "number" || !isFinite(o.endsAt) || !(o.total > 0)) return null;
    return { action: o.action, endsAt: o.endsAt, total: o.total };
}
// What runs at the end (lock: the shell's own lock screen → null)
function command(action) {
    if (action === "poweroff" || action === "reboot" || action === "suspend") return ["systemctl", action];
    return null;
}

if (typeof module !== "undefined") module.exports = { ACTIONS, WARN_BEFORE, MISS_AFTER, MAX_MINUTES, PRESETS, plan, minutesUntil, pause, resume, step, restore, command };
