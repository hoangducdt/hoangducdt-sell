// 6.112.2: where the machine is, from its public IP (opt-in: location.auto) — the weather's place
// instead of a typed city, and a time zone to suggest / set. Asked of ipinfo.io, then ipapi.co if that
// fails; only while the location switch (6.52, org.gnome.system.location) is not off.
// Plain functions (no .pragma): also loaded by node for the tests.

const URLS = ["https://ipinfo.io/json", "https://ipapi.co/json/"];
const EVERY_MS = 3 * 3600 * 1000;      // again every 3 h (and when the network comes back)

function _num(v) { const n = typeof v === "number" ? v : parseFloat(v); return isFinite(n) ? n : NaN; }
function _txt(v) { return typeof v === "string" ? v.replace(/[\x00-\x1f\x7f]/g, "").trim().slice(0, 80) : ""; }

// ipinfo: { city, country, loc: "lat,lon", timezone } · ipapi: { city, country_name, latitude, longitude, timezone }
function parse(j) {
    if (!j || typeof j !== "object" || j.error) return null;
    let lat = NaN, lon = NaN;
    if (typeof j.loc === "string") { const p = j.loc.split(","); lat = _num(p[0]); lon = _num(p[1]); }
    else { lat = _num(j.latitude); lon = _num(j.longitude); }
    if (!(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) return null;
    const tz = typeof j.timezone === "string" && /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(j.timezone) ? j.timezone : "";
    return { city: _txt(j.city), country: _txt(j.country_name || j.country), lat, lon, timezone: tz };
}

// what to do with the zone found: "none" | "ask" (a notification with a button) | "set" (timedatectl)
// tried: the zones already asked / set this session (a "no" or a refused password is not asked again)
function tzAction(mode, found, current, zones, tried) {
    if (mode !== "ask" && mode !== "auto") return "none";
    if (!found || found === current || !Array.isArray(zones) || zones.indexOf(found) < 0) return "none";
    if (Array.isArray(tried) && tried.indexOf(found) >= 0) return "none";
    return mode === "auto" ? "set" : "ask";
}

// on: location.auto · switchKnown: the location switch exists here · switchOn: it is on
function allowed(on, switchKnown, switchOn) { return on === true && (!switchKnown || switchOn === true); }

if (typeof module !== "undefined") module.exports = { URLS, EVERY_MS, parse, tzAction, allowed };
