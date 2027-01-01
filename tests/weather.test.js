const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../lib/weather.js");

test("WMO codes map to icon + Vietnamese label", () => {
  assert.deepEqual(W.describe(0, true), { icon: "clear_day", label: "Trời quang" });
  assert.deepEqual(W.describe(0, false), { icon: "clear_night", label: "Trời quang" });
  assert.equal(W.describe(63, true).icon, "rainy");
  assert.equal(W.describe(95, true).icon, "thunderstorm");
  assert.equal(W.describe(71, true).icon, "weather_snowy");
  assert.equal(W.describe(999, true).icon, "cloud");
});

test("parseForecast extracts current + daily", () => {
  const j = {
    current: { temperature_2m: 27.4, weather_code: 2, wind_speed_10m: 9.1, relative_humidity_2m: 80, is_day: 1 },
    daily: { time: ["2026-11-30", "2026-12-01"], weather_code: [3, 61], temperature_2m_max: [30.2, 28], temperature_2m_min: [22.1, 21.5] }
  };
  const f = W.parseForecast(j);
  assert.equal(f.temp, 27);
  assert.equal(f.humidity, 80);
  assert.equal(f.icon, "partly_cloudy_day");
  assert.equal(f.days.length, 2);
  assert.deepEqual(f.days[1], { date: "2026-12-01", icon: "rainy", label: "Mưa", max: 28, min: 22, uv: null, rain: null, rainSum: null, sunrise: null, sunset: null, code: 61, feelsMax: null, feelsMin: null, gust: null, snow: null });
  assert.equal(W.parseForecast({}), null);
});

test("parseForecast: hourly orbit points every 3h from the current hour, feels-like and rain", () => {
  const times = [], temps = [], codes = [], rain = [], day = [];
  for (let h = 0; h < 48; h++) {
    const d = h < 24 ? "2026-11-30" : "2026-12-01";
    times.push(d + "T" + String(h % 24).padStart(2, "0") + ":00");
    temps.push(20 + h * 0.5); codes.push(h % 2 ? 3 : 0); rain.push(h); day.push(h % 24 >= 6 && h % 24 < 18 ? 1 : 0);
  }
  const j = {
    current: { time: "2026-11-30T09:45", temperature_2m: 25, apparent_temperature: 27.6, weather_code: 0, wind_speed_10m: 5, relative_humidity_2m: 70, is_day: 1 },
    hourly: { time: times, temperature_2m: temps, weather_code: codes, precipitation_probability: rain, is_day: day },
    daily: { time: ["2026-11-30"], weather_code: [0], temperature_2m_max: [30], temperature_2m_min: [20] }
  };
  const f = W.parseForecast(j);
  assert.equal(f.feels, 28);
  assert.equal(f.rain, 9);
  assert.equal(f.hours.length, 8);
  assert.deepEqual(f.hours.map(h => h.time), ["09:00", "12:00", "15:00", "18:00", "21:00", "00:00", "03:00", "06:00"]);
  assert.equal(f.hours[0].now, true);
  assert.equal(f.hours[1].now, false);
  assert.equal(f.hours[0].temp, 24.5);
});

test("parseForecast without hourly still works", () => {
  const f = W.parseForecast({ current: { temperature_2m: 1, weather_code: 0, is_day: 1 }, daily: { time: [], weather_code: [], temperature_2m_max: [], temperature_2m_min: [] } });
  assert.deepEqual(f.hours, []);
});

test("parseForecast: satellite strip = one slot before now, then every 3h, with a day label at midnight", () => {
  const times = [], temps = [], codes = [], day = [];
  for (let h = 0; h < 72; h++) {
    const d = ["2026-11-30", "2026-12-01", "2026-12-02"][Math.floor(h / 24)];
    times.push(d + "T" + String(h % 24).padStart(2, "0") + ":00");
    temps.push(20 + h * 0.5); codes.push(0); day.push(1);
  }
  const f = W.parseForecast({
    current: { time: "2026-11-30T09:45", temperature_2m: 25, weather_code: 0, wind_speed_10m: 5, relative_humidity_2m: 70, is_day: 1 },
    hourly: { time: times, temperature_2m: temps, weather_code: codes, is_day: day },
    daily: { time: ["2026-11-30"], weather_code: [0], temperature_2m_max: [30], temperature_2m_min: [20] }
  });
  assert.equal(f.strip[0].time, "06:00");
  assert.equal(f.strip[1].time, "09:00");
  assert.equal(f.strip[1].now, true);
  assert.equal(f.stripNow, 1);
  assert.equal(f.strip.filter(s => s.now).length, 1);
  assert.ok(f.strip.length >= 20 && f.strip.length <= 24);
  const mid = f.strip.find(s => s.time === "00:00");
  assert.equal(mid.day, "01/12");
  assert.equal(f.strip[1].day, "");
});

test("strip day marker appears on the first slot of a new day even when no slot hits 00:00", () => {
  const times = [], temps = [], codes = [], day = [];
  for (let h = 0; h < 72; h++) {
    const d = ["2026-11-30", "2026-12-01", "2026-12-02"][Math.floor(h / 24)];
    times.push(d + "T" + String(h % 24).padStart(2, "0") + ":00");
    temps.push(20); codes.push(0); day.push(1);
  }
  const f = W.parseForecast({
    current: { time: "2026-11-30T14:10", temperature_2m: 25, weather_code: 0, wind_speed_10m: 5, relative_humidity_2m: 70, is_day: 1 },
    hourly: { time: times, temperature_2m: temps, weather_code: codes, is_day: day },
    daily: { time: ["2026-11-30"], weather_code: [0], temperature_2m_max: [30], temperature_2m_min: [20] }
  });
  const marked = f.strip.filter(s => s.day);
  assert.equal(marked[0].time, "02:00");
  assert.equal(marked[0].day, "01/12");
  assert.equal(marked[1].day, "02/12");
  assert.equal(f.strip[0].day, "");
});

test("parseForecast: UV now and per day, rain chance and rain sum, sunrise / sunset", () => {
  const f = W.parseForecast({
    current: { temperature_2m: 30, weather_code: 0, is_day: 1, uv_index: 7.46 },
    daily: { time: ["2026-12-16", "2026-12-17"], weather_code: [0, 61], temperature_2m_max: [31, 29], temperature_2m_min: [22, 21],
             uv_index_max: [9.1, null], precipitation_probability_max: [10, 80], precipitation_sum: [0, 12.34],
             sunrise: ["2026-12-16T06:10", "2026-12-17T06:11"], sunset: ["2026-12-16T17:30", "2026-12-17T17:31"] }
  });
  assert.equal(f.uv, 7.5);
  assert.deepEqual(f.days.map(d => [d.uv, d.rain, d.rainSum, d.sunrise, d.sunset]),
    [[9.1, 10, 0, "06:10", "17:30"], [null, 80, 12.3, "06:11", "17:31"]]);
  const g = W.parseForecast({ current: { temperature_2m: 1, weather_code: 0 }, daily: { time: ["2026-12-16"], weather_code: [0], temperature_2m_max: [1], temperature_2m_min: [0] } });
  assert.equal(g.uv, null);
  assert.equal(g.days[0].uv, null);
});

test("uvLevel: WHO bands", () => {
  assert.deepEqual([0, 2.9, 3, 5.9, 6, 7.9, 8, 10.9, 11].map(v => W.uvLevel(v).index), [0, 0, 1, 1, 2, 2, 3, 3, 4]);
  assert.equal(W.uvLevel(1).label, "Thấp");
  assert.equal(W.uvLevel(null), null);
});

test("parseForecast: feels-like max / min, gusts and snow per day", () => {
  const f = W.parseForecast({ current: { temperature_2m: 1, weather_code: 0 },
    daily: { time: ["2026-12-16"], weather_code: [0], temperature_2m_max: [1], temperature_2m_min: [0],
             apparent_temperature_max: [40.4], apparent_temperature_min: [-3.6], wind_gusts_10m_max: [61.2], snowfall_sum: [2.34] } });
  assert.deepEqual([f.days[0].feelsMax, f.days[0].feelsMin, f.days[0].gust, f.days[0].snow], [40, -4, 61, 2.3]);
});

test("alerts: thresholds, the worse band only, today and tomorrow only, Fahrenheit converted", () => {
  const day = (o) => Object.assign({ date: "2026-12-16", code: 0, feelsMax: 30, feelsMin: 20, uv: 5, rainSum: 0, gust: 20, snow: 0 }, o);
  const ids = l => l.map(a => a.kind + ":" + a.level + ":" + a.day);
  assert.deepEqual(ids(W.alerts({ days: [day({}), day({})] }, "c")), []);
  assert.deepEqual(ids(W.alerts({ days: [day({ feelsMax: 36 }), day({ feelsMax: 41 })] }, "c")), ["heat:1:0", "heat:2:1"]);
  assert.deepEqual(ids(W.alerts({ days: [day({ uv: 8.5, rainSum: 55, gust: 52, code: 95 })] }, "c")).sort(), ["rain:2:0", "storm:1:0", "uv:1:0", "wind:1:0"]);
  assert.deepEqual(ids(W.alerts({ days: [day({ feelsMin: -12, snow: 6, code: 99 })] }, "c")).sort(), ["cold:2:0", "snow:1:0", "storm:2:0"]);
  assert.deepEqual(ids(W.alerts({ days: [day({}), day({}), day({ feelsMax: 45 })] }, "c")), []);
  assert.deepEqual(ids(W.alerts({ days: [day({ feelsMax: 100, feelsMin: 60 })] }, "f")), ["heat:1:0"]);
  assert.deepEqual(W.alerts(null, "c"), []);
  const a = W.alerts({ days: [day({ feelsMax: 41 })] }, "c")[0];
  assert.equal(a.id, "heat:2026-12-16");
  assert.ok(a.label && a.icon);
});

test("newAlerts: each warning once (by kind and date), a worse one again", () => {
  const a = [{ id: "heat:2026-12-16", level: 1 }, { id: "uv:2026-12-16", level: 1 }];
  const r1 = W.newAlerts(a, {});
  assert.deepEqual(r1.fresh.map(x => x.id), ["heat:2026-12-16", "uv:2026-12-16"]);
  const r2 = W.newAlerts(a, r1.seen);
  assert.deepEqual(r2.fresh, []);
  const r3 = W.newAlerts([{ id: "heat:2026-12-16", level: 2 }], r2.seen);
  assert.deepEqual(r3.fresh.map(x => x.level), [2]);
});

test("parseCities: from a list or comma text, trimmed, unique (case-blind), without the main city, at most 6", () => {
  assert.deepEqual(W.parseCities("Hà Nội, Đà Nẵng ,, hà nội; Huế", "Đà Nẵng"), ["Hà Nội", "Huế"]);
  assert.deepEqual(W.parseCities(["Paris", " Tokyo "], ""), ["Paris", "Tokyo"]);
  assert.equal(W.parseCities("a,b,c,d,e,f,g,h", "").length, W.MAX_CITIES);
  assert.deepEqual(W.parseCities(null, "x"), []);
});

test("parseBrief: now + today's high / low; junk → null", () => {
  assert.deepEqual(W.parseBrief({ current: { temperature_2m: 18.6, weather_code: 3, is_day: 1 }, daily: { temperature_2m_max: [21.2], temperature_2m_min: [14.6] } }),
    { temp: 19, icon: "cloud", label: "Nhiều mây", max: 21, min: 15 });
  assert.deepEqual(W.parseBrief({ current: { temperature_2m: 1, weather_code: 0, is_day: 0 } }), { temp: 1, icon: "clear_night", label: "Trời quang", max: null, min: null });
  assert.equal(W.parseBrief({}), null);
});

test("pruneSeen: the warnings told for days before today are dropped (the list kept on disk stays small)", () => {
  const seen = { "heat:2026-12-15": 1, "heat:2026-12-16": 2, "uv:2026-12-17": 1, "junk": 1, "rain:": 1 };
  assert.deepEqual(W.pruneSeen(seen, "2026-12-16"), { "heat:2026-12-16": 2, "uv:2026-12-17": 1 });
  assert.deepEqual(W.pruneSeen(null, "2026-12-16"), {});
  assert.deepEqual(W.pruneSeen({ "heat:2026-12-16": "x" }, "2026-12-16"), {});
});

test("a view that starts showing the weather fetches after the place has settled: saving coordinates must not re-enter the place binding", () => {
    const s = require("node:fs").readFileSync(require("node:path").join(__dirname, "../services/Weather.qml"), "utf8");
    assert.match(s, /if \(users === 1\) Qt\.callLater\(refreshIfStale\);/);
    assert.match(s, /function refreshIfStale\(\): void \{\s*if \(users > 0 && /);
});
