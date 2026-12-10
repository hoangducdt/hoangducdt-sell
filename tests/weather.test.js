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
  assert.deepEqual(f.days[1], { date: "2026-12-01", icon: "rainy", label: "Mưa", max: 28, min: 22 });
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
