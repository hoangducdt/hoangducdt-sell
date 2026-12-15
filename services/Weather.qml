pragma Singleton
import QtQuick
import Quickshell
import qs.config
import "../lib/weather.js" as Wx
import "../lib/period.js" as P
import "../lib/automode.js" as AM

// Weather from open-meteo for `weather.city` (no automatic location lookup).
// Fetches only while some view holds it (acquire/release), at most every 30 min.
Singleton {
    id: root

    readonly property string city: Config.get("weather.city", "")
    property var forecast: null
    property string place: ""
    // "Thành phố Hồ Chí Minh, Việt Nam" → "Hồ Chí Minh" (widgets have little room)
    readonly property string shortPlace: place.split(",")[0].replace(/^(Thành phố|Thị xã|Tỉnh|City of)\s+/i, "")
    property string error: ""
    property int users: 0
    property real fetchedAt: 0
    property string fetchedFor: ""
    // weather.unit: "c" | "f" · weather.interval: refresh period in minutes
    readonly property string unit: String(Config.get("weather.unit", "c")).toLowerCase() === "f" ? "f" : "c"
    // label follows the unit the shown forecast was fetched in (not the requested one)
    property string fetchedUnit: unit
    readonly property string unitLabel: fetchedUnit === "f" ? "°F" : "°C"
    readonly property real intervalMs: P.periodMs(Config.get("weather.interval", 30), 60000, 30, 5, 1440)
    onUnitChanged: if (fetchedFor !== "") refresh()
    Timer { interval: root.intervalMs; repeat: true; running: root.users > 0 && root.city !== ""; onTriggered: root.refresh() }

    function acquire(): void {
        users++;
        if (users === 1) refreshIfStale();
    }
    function release(): void { users = Math.max(0, users - 1); }
    function refreshIfStale(): void {
        if (fetchedFor !== city || Date.now() - fetchedAt > intervalMs) refresh();
    }
    function refresh(): void {
        const forCity = city;
        const forUnit = unit;
        if (!forCity) { forecast = null; place = ""; error = ""; return; }
        if (fetchedFor !== forCity) { forecast = null; place = ""; }
        error = "";
        get("https://geocoding-api.open-meteo.com/v1/search?count=1&language=vi&name=" + encodeURIComponent(forCity), forCity, geo => {
            const r = geo?.results?.[0];
            if (!r) { error = I18n.tr("Không tìm thấy “") + forCity + "”"; return; }
            // the city's coordinates, for light / dark at sunrise / sunset (services/AutoMode.qml)
            const c = AM.coords(r.latitude, r.longitude);
            if (c && JSON.stringify(c) !== JSON.stringify(Config.get("weather.coords", null))) Config.set("weather.coords", c);
            get("https://api.open-meteo.com/v1/forecast?latitude=" + r.latitude + "&longitude=" + r.longitude
                + "&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,relative_humidity_2m,is_day"
                + "&hourly=temperature_2m,weather_code,precipitation_probability,is_day"
                + "&daily=weather_code,temperature_2m_max,temperature_2m_min&forecast_days=5&timezone=auto"
                + (root.unit === "f" ? "&temperature_unit=fahrenheit" : ""), forCity, j => {
                if (forUnit !== root.unit) return;   // unit changed while fetching: a newer request follows
                forecast = Wx.parseForecast(j);
                fetchedUnit = forUnit;
                place = r.name + (r.country ? ", " + r.country : "");
                error = forecast ? "" : I18n.tr("Dữ liệu thời tiết lỗi");
                fetchedAt = Date.now();
                fetchedFor = forCity;
            });
        });
    }
    // Drops responses for a city that is no longer configured.
    function get(url: string, forCity: string, cb: var): void {
        const xhr = new XMLHttpRequest();
        xhr.onreadystatechange = () => {
            if (xhr.readyState !== XMLHttpRequest.DONE || forCity !== root.city) return;
            if (xhr.status !== 200) { root.error = I18n.tr("Không tải được thời tiết"); return; }
            try { cb(JSON.parse(xhr.responseText)); } catch (e) { root.error = I18n.tr("Dữ liệu thời tiết lỗi"); }
        };
        xhr.open("GET", url);
        xhr.send();
    }

    onCityChanged: if (users > 0) refresh()
}
