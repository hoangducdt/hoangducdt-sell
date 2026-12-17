// 6.73.4: the air quality widget — Open-Meteo's air quality API at the weather city's coordinates
// (weather.coords). Plain functions (no .pragma): also loaded by node for the tests.

// Six bands, the colours every AQI chart uses (their meaning is the colour: not themed)
var LEVELS = [
    { label: "Tốt", color: "#3fbf5a" },
    { label: "Trung bình", color: "#e8c51a" },
    { label: "Kém với nhóm nhạy cảm", color: "#f08a24" },
    { label: "Kém", color: "#e0433a" },
    { label: "Rất kém", color: "#8f3f97" },
    { label: "Nguy hại", color: "#7e0023" }
];
// upper bound of each band but the last: US EPA AQI · European AQI
var BANDS = { us: [50, 100, 150, 200, 300], eu: [20, 40, 60, 80, 100] };

function _num(x) { return typeof x === "number" && isFinite(x); }
function _field(scale) { return scale === "eu" ? "european_aqi" : "us_aqi"; }

function url(coords, scale) {
    if (!coords || !_num(coords.lat) || !_num(coords.lon)) return "";
    return "https://air-quality-api.open-meteo.com/v1/air-quality?latitude=" + coords.lat + "&longitude=" + coords.lon
        + "&current=" + _field(scale) + ",pm2_5,pm10&timezone=auto";
}

// → { aqi, pm25, pm10 } (pm: µg/m³, one decimal; null when missing); null without an index
function parse(j, scale) {
    var c = j && j.current;
    if (!c || !_num(c[_field(scale)])) return null;
    var r1 = function (v) { return _num(v) ? Math.round(v * 10) / 10 : null; };
    return { aqi: Math.round(c[_field(scale)]), pm25: r1(c.pm2_5), pm10: r1(c.pm10) };
}

function level(aqi, scale) {
    var b = BANDS[scale === "eu" ? "eu" : "us"], i = 0;
    while (i < b.length && aqi > b[i]) i++;
    return { index: i, label: LEVELS[i].label, color: LEVELS[i].color };
}

if (typeof module !== "undefined") module.exports = { LEVELS, url, parse, level };
