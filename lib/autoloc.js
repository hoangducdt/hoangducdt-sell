const URLS = ["https://ipinfo.io/json", "https://ipapi.co/json/"];
const EVERY_MS = 3 * 3600 * 1000;

function _num(v) { const n = typeof v === "number" ? v : parseFloat(v); return isFinite(n) ? n : NaN; }
function _txt(v) { return typeof v === "string" ? v.replace(/[\x00-\x1f\x7f]/g, "").trim().slice(0, 80) : ""; }

function parse(j) {
    if (!j || typeof j !== "object" || j.error) return null;
    const p = typeof j.loc === "string" ? j.loc.split(",") : [j.latitude, j.longitude];
    const lat = _num(p[0]), lon = _num(p[1]);
    if (!(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) return null;
    const tz = typeof j.timezone === "string" && /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(j.timezone) ? j.timezone : "";
    return { city: _txt(j.city), country: _txt(j.country_name || j.country), lat, lon, timezone: tz };
}

function tzAction(mode, found, current, zones, tried) {
    if (mode !== "ask" && mode !== "auto") return "none";
    if (!found || found === current || !Array.isArray(zones) || zones.indexOf(found) < 0) return "none";
    if (Array.isArray(tried) && tried.indexOf(found) >= 0) return "none";
    return mode === "auto" ? "set" : "ask";
}

function allowed(on, switchKnown, switchOn) { return on === true && (!switchKnown || switchOn === true); }

if (typeof module !== "undefined") module.exports = { URLS, EVERY_MS, parse, tzAction, allowed };
