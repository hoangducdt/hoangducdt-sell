// Keep the screen on (6.2): for a while — Idle.caffeineUntil, ms epoch, 0 = until turned off — or
// while a window of a listed app is open (idle.caffeineApps, globs as in game mode's app list).
// services/Idle.qml runs one timer to the end; the bar chip shows what is left and scrolls it ±15 min.

const G = (typeof require !== "undefined") ? require("./gamemode.js") : null;

const DURATIONS = [0, 15, 30, 60, 120];
const STEP = 15, DAY = 1440, MIN = 60000;

function minutesLeft(until, now) {
    return until > now ? Math.ceil((until - now) / MIN) : 0;
}
function label(min) {
    if (!(min > 0)) return "";
    if (min < 60) return min + "m";
    const h = Math.floor(min / 60), m = min % 60;
    return h + "h" + (m ? String(m).padStart(2, "0") : "");
}
function untilFor(minutes, now) {
    const m = typeof minutes === "number" && isFinite(minutes) ? Math.min(DAY, Math.round(minutes)) : 0;
    return m > 0 ? now + m * MIN : 0;
}
// dir +1 / −1 → { on, until }
function scroll(until, now, dir) {
    if (!until) return dir < 0 ? { on: true, until: now + 60 * MIN } : { on: true, until: 0 };
    const left = minutesLeft(until, now) + (dir < 0 ? -STEP : STEP);
    if (left <= 0) return { on: false, until: 0 };
    return { on: true, until: now + Math.min(DAY, left) * MIN };
}
function autoWanted(appIds, globs, match) {
    const m = match || (G && G.matchApp);
    if (!Array.isArray(globs) || !globs.length) return false;
    return (appIds || []).some(a => m(a, globs));
}

if (typeof module !== "undefined") module.exports = { DURATIONS, minutesLeft, label, untilFor, scroll, autoWanted };
