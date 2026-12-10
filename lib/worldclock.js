// World clock (5.49): other time zones in the bar clock's tooltip (Settings → Bar → Đồng hồ).
// Config: bar.clock.zones = "Asia/Tokyo, Europe/London=London" — a zone, "=label" optional.
// The offsets come from `date` (tzdata) when the pointer rests on the clock: the QML engine has no
// time zone database, and asking on hover only keeps it right across DST without polling.

const MAX = 6;
// tzdata names: Region/City[/Sub], or UTC / GMT — no "." so nothing outside the zoneinfo folder
const ZONE = /^(?:UTC|GMT|[A-Za-z]+(?:\/[A-Za-z0-9_+-]+){1,2})$/;

function _city(z) { return z.slice(z.lastIndexOf("/") + 1).replace(/_/g, " "); }

// "Asia/Tokyo, Europe/London=London" → [{ zone, label }]; bad or repeated entries dropped, at most MAX
function zones(str) {
    const out = [];
    for (const part of String(str == null ? "" : str).split(/[,;\n]/)) {
        const i = part.indexOf("=");
        const zone = (i < 0 ? part : part.slice(0, i)).trim();
        if (!ZONE.test(zone) || out.some(o => o.zone === zone)) continue;
        const label = (i < 0 ? "" : part.slice(i + 1)).replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 24);
        out.push({ zone, label: label || _city(zone) });
        if (out.length >= MAX) break;
    }
    return out;
}

// one line per zone: its UTC offset (+0900), or "?" when tzdata has no such zone. The zones are
// arguments, never part of the script.
function argv(list) {
    const script = 'for z; do if [ -f "/usr/share/zoneinfo/$z" ]; then TZ="$z" date +%z; else echo "?"; fi; done';
    return ["sh", "-c", script, "worldclock"].concat((list || []).map(o => o.zone));
}

// `date +%z` lines → minutes east of UTC (null = unknown zone)
function offsets(out, n) {
    const lines = String(out == null ? "" : out).split("\n");
    const res = [];
    for (let i = 0; i < n; i++) {
        const m = /^([+-])(\d\d)(\d\d)$/.exec((lines[i] || "").trim());
        res.push(m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : null);
    }
    return res;
}

// a Date whose local fields read the zone's wall time (offMin east of UTC)
function shift(now, offMin) {
    return new Date(now.getTime() + (offMin + now.getTimezoneOffset()) * 60000);
}

// the zone's calendar day against ours: -1 (yesterday), 0, 1 (tomorrow)
function dayDiff(now, shifted) {
    const a = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const b = Date.UTC(shifted.getFullYear(), shifted.getMonth(), shifted.getDate());
    return Math.round((b - a) / 86400000);
}

if (typeof module !== "undefined") module.exports = { MAX, zones, argv, offsets, shift, dayDiff };
