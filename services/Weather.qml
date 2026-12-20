pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/weather.js" as Wx
import "../lib/period.js" as P
import "../lib/automode.js" as AM
import "../lib/proc.js" as Proc

// Weather from open-meteo for `weather.city`, or (6.112.2, location.auto + location.weather) for where
// the machine is (services/AutoLocation.qml: coordinates, no city lookup).
// Fetches only while some view holds it (acquire/release), at most every 30 min.
Singleton {
    id: root

    readonly property var autoPlace: AutoLocation.weatherPlace
    readonly property string city: autoPlace ? (autoPlace.city || autoPlace.country || "?") : Config.get("weather.city", "")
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
    // (deferred: refresh() may Config.set weather.coords — a binding loop inside this change, audit 11 R1#4)
    onUnitChanged: if (fetchedFor !== "") Qt.callLater(refresh)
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
        refreshOthers();
        const forCity = city;
        const forUnit = unit;
        if (!forCity) { forecast = null; place = ""; error = ""; return; }
        if (fetchedFor !== forCity) { forecast = null; place = ""; }
        error = "";
        const ap = autoPlace;
        if (ap) { forecastAt({ latitude: ap.lat, longitude: ap.lon, name: ap.city || ap.country, country: ap.city ? ap.country : "" }, forCity, forUnit); return; }
        get("https://geocoding-api.open-meteo.com/v1/search?count=1&language=vi&name=" + encodeURIComponent(forCity), forCity, geo => {
            const r = geo?.results?.[0];
            if (!r) { error = I18n.tr("Không tìm thấy “") + forCity + "”"; return; }
            forecastAt(r, forCity, forUnit);
        });
    }
    // r: { latitude, longitude, name, country } (an open-meteo geocoding result, or the auto location)
    function forecastAt(r: var, forCity: string, forUnit: string): void {
        // the city's coordinates, for light / dark at sunrise / sunset (services/AutoMode.qml)
        const c = AM.coords(r.latitude, r.longitude);
        if (c && JSON.stringify(c) !== JSON.stringify(Config.get("weather.coords", null))) Config.set("weather.coords", c);
        get("https://api.open-meteo.com/v1/forecast?latitude=" + r.latitude + "&longitude=" + r.longitude
            + "&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,relative_humidity_2m,is_day,uv_index"
            + "&hourly=temperature_2m,weather_code,precipitation_probability,is_day"
            // 6.75.1: 7 days, UV max, rain chance / sum, sunrise / sunset
            + "&daily=weather_code,temperature_2m_max,temperature_2m_min,uv_index_max,precipitation_probability_max,precipitation_sum,sunrise,sunset"
            + ",apparent_temperature_max,apparent_temperature_min,wind_gusts_10m_max,snowfall_sum"   // 6.75.2: warnings
            + "&forecast_days=7&timezone=auto"
            + (root.unit === "f" ? "&temperature_unit=fahrenheit" : ""), forCity, j => {
            if (forUnit !== root.unit) return;   // unit changed while fetching: a newer request follows
            forecast = Wx.parseForecast(j);
            fetchedUnit = forUnit;
            root.warn();
            place = r.name + (r.country ? ", " + r.country : "");
            error = forecast ? "" : I18n.tr("Dữ liệu thời tiết lỗi");
            fetchedAt = Date.now();
            fetchedFor = forCity;
        });
    }
    // 6.75.2: warnings for today / tomorrow worked out from the forecast; each one told once as a
    // notification (weather.alerts), again only when it gets worse (kept in the state dir: a restart the
    // same day does not tell them again)
    readonly property var alerts: Wx.alerts(forecast, fetchedUnit)
    property var alertsSeen: ({})
    property bool seenLoaded: false
    property bool warnPending: false
    function warn(): void {
        if (!seenLoaded) { warnPending = true; return; }
        warnPending = false;
        const r = Wx.newAlerts(alerts, alertsSeen);
        alertsSeen = r.seen;
        if (r.fresh.length) seenFile.setText(JSON.stringify(Wx.pruneSeen(r.seen, Qt.formatDate(new Date(), "yyyy-MM-dd"))));
        if (Config.get("weather.alerts", true) !== true) return;
        for (const a of r.fresh)
            Quickshell.execDetached(Proc.notifyArgv(
                I18n.tr(a.label) + " · " + (a.day === 0 ? I18n.tr("hôm nay") : I18n.tr("ngày mai")),
                (shortPlace || city) + " — " + I18n.tr("theo dự báo thời tiết"),
                { urgency: a.level === 2 ? "critical" : "normal", icon: "weather-severe-alert" }));
    }
    FileView {
        id: seenFile
        path: Paths.stateDir + "/weather-alerts.json"
        atomicWrites: true
        printErrors: false       // none until a first warning
        onLoaded: {
            try { root.alertsSeen = Wx.pruneSeen(JSON.parse(text()), Qt.formatDate(new Date(), "yyyy-MM-dd")); } catch (e) {}
            root.seenLoaded = true;
            if (root.warnPending) root.warn();
        }
        onLoadFailed: { root.seenLoaded = true; if (root.warnPending) root.warn(); }
    }
    // 6.75.3: more cities (weather.cities): a card each — now + today's high / low, fetched with the main one
    readonly property var cities: Wx.parseCities(Config.get("weather.cities", []), city)
    // (its value is a new object on every Config.set: the handler watches this — audit 10 R5#1/#2)
    readonly property string citiesKey: JSON.stringify(cities)
    property var others: ({})        // name → { place, temp, icon, label, max, min } | { error: true }
    onCitiesKeyChanged: if (users > 0) refreshOthers()
    function refreshOthers(): void {
        const keep = {};
        for (const n of cities) if (others[n]) keep[n] = others[n];
        others = keep;
        for (const n of cities) fetchOther(n);
    }
    function fetchOther(n: string): void {
        const done = v => { if (root.cities.indexOf(n) >= 0) root.others = Object.assign({}, root.others, { [n]: v }); };
        getJson("https://geocoding-api.open-meteo.com/v1/search?count=1&language=vi&name=" + encodeURIComponent(n), geo => {
            const r = geo?.results?.[0];
            if (!r) { done({ error: true }); return; }
            getJson("https://api.open-meteo.com/v1/forecast?latitude=" + r.latitude + "&longitude=" + r.longitude
                + "&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min&forecast_days=1&timezone=auto"
                + (root.unit === "f" ? "&temperature_unit=fahrenheit" : ""), j => {
                const b = Wx.parseBrief(j);
                done(b ? Object.assign({ place: r.name }, b) : { error: true });
            }, () => done({ error: true }));
        }, () => done({ error: true }));
    }
    function getJson(url: string, cb: var, fail: var): void {
        const xhr = new XMLHttpRequest();
        xhr.onreadystatechange = () => {
            if (xhr.readyState !== XMLHttpRequest.DONE) return;
            let j = null;
            try { j = xhr.status === 200 ? JSON.parse(xhr.responseText) : null; } catch (e) { j = null; }
            if (j) cb(j); else fail();
        };
        xhr.open("GET", url);
        xhr.send();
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

    onCityChanged: if (users > 0) Qt.callLater(refresh)
}
