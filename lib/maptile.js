// 6.73.5: the map widget — OpenStreetMap tiles (256 px, Web Mercator) around a point, downloaded once
// into a cache (the tile usage policy: an identifying user agent, cached tiles, no bulk fetching).
// Plain functions (no .pragma): also loaded by node for the tests.

var TILE = 256;
var MIN_Z = 2, MAX_Z = 18;
var UA = "hoangducdt-sell (desktop map widget)";

function _num(x) { return typeof x === "number" && isFinite(x); }

// fractional tile coordinates of a point at zoom z
function tileXY(lat, lon, z) {
    var n = Math.pow(2, z);
    var la = Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI / 180;
    return { x: (lon + 180) / 360 * n, y: (1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2 * n };
}

// The tiles covering a w×h box with the point at its centre: [{ z, x, y, left, top }] (x wrapped
// around the date line; rows above / below the map left out)
function layout(lat, lon, z, w, h) {
    var p = tileXY(lat, lon, z), n = Math.pow(2, z), out = [];
    var x0 = Math.floor(p.x - w / 2 / TILE), x1 = Math.floor(p.x + (w / 2 - 1) / TILE);
    var y0 = Math.floor(p.y - h / 2 / TILE), y1 = Math.floor(p.y + (h / 2 - 1) / TILE);
    for (var ty = y0; ty <= y1; ty++) {
        if (ty < 0 || ty >= n) continue;
        for (var tx = x0; tx <= x1; tx++)
            out.push({ z: z, x: ((tx % n) + n) % n, y: ty, left: w / 2 + (tx - p.x) * TILE, top: h / 2 + (ty - p.y) * TILE });
    }
    return out;
}

// "21.0285, 105.8542" (or a space between) → { lat, lon }; null when not a point on the map
function parsePlace(s) {
    var m = String(s == null ? "" : s).trim().match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/);
    if (!m) return null;
    var lat = parseFloat(m[1]), lon = parseFloat(m[2]);
    return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat: lat, lon: lon } : null;
}

function _ok(t) {
    return t && _num(t.z) && t.z >= 0 && t.z <= 19 && _num(t.x) && _num(t.y)
        && t.x >= 0 && t.y >= 0 && t.x < Math.pow(2, t.z) && t.y < Math.pow(2, t.z);
}
function tileUrl(t) { return "https://tile.openstreetmap.org/" + t.z + "/" + t.x + "/" + t.y + ".png"; }
function tilePath(dir, t) { return dir + "/" + t.z + "/" + t.x + "/" + t.y + ".png"; }
function tileKey(t) { return t.z + "/" + t.x + "/" + t.y; }
// fetch one tile into the cache unless it is there: https only, ≤ 2 MiB, 20 s, a .part file renamed when whole
function fetchArgv(dir, t) {
    if (!_ok(t)) return null;
    var f = tilePath(dir, t);
    return ["sh", "-c", '[ -s "$2" ] || { mkdir -p "$1" && curl -fsSL --proto =https --proto-redir =https --max-filesize 2097152 -m 20 -A "' + UA
            + '" -o "$2.part" "$3" && mv -f "$2.part" "$2" || { rm -f "$2.part"; exit 9; }; }', "sh",
            f.slice(0, f.lastIndexOf("/")), f, tileUrl(t)];
}

function osmLink(lat, lon, z) {
    return "https://www.openstreetmap.org/?mlat=" + lat + "&mlon=" + lon + "#map=" + z + "/" + lat + "/" + lon;
}

if (typeof module !== "undefined") module.exports = { TILE, MIN_Z, MAX_Z, tileXY, layout, parsePlace, tileUrl, tilePath, tileKey, fetchArgv, osmLink };
