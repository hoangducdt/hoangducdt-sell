pragma Singleton
import QtQuick
import Quickshell
import qs.config
import "../lib/aqi.js" as A

// 6.73.4: air quality (Open-Meteo, lib/aqi.js) at the weather city's coordinates (weather.coords,
// written by Weather when it looks the city up). Fetched only while a widget holds it, every 30 min.
//   now[scale] = { aqi, pm25, pm10 } · error: "" | "network" | "format"
Singleton {
    id: root

    readonly property var coords: Config.get("weather.coords", null)
    // (its value is a new object on every Config.set: the handler watches this — audit 10 R5#1/#2)
    readonly property string coordsKey: JSON.stringify(coords)
    property var now: ({})
    property string error: ""
    property var scales: ({})        // scale → widgets holding it
    property var fetchedAt: ({})     // scale → ms
    property string fetchedFor: ""   // the coordinates the values are for
    readonly property real intervalMs: 30 * 60000

    function acquire(scale: string): void {
        scales = Object.assign({}, scales, { [scale]: (scales[scale] ?? 0) + 1 });
        refreshIfStale(scale);
    }
    function release(scale: string): void {
        if (!scales[scale]) return;
        const s = Object.assign({}, scales);
        if (--s[scale] <= 0) delete s[scale];
        scales = s;
    }
    function refreshIfStale(scale: string): void {
        if (fetchedFor !== JSON.stringify(coords) || Date.now() - (fetchedAt[scale] ?? 0) > intervalMs) refresh(scale);
    }
    function refresh(scale: string): void {
        const u = A.url(coords, scale);
        if (!u) return;
        const forCoords = JSON.stringify(coords);
        const xhr = new XMLHttpRequest();
        xhr.onreadystatechange = () => {
            if (xhr.readyState !== XMLHttpRequest.DONE || forCoords !== JSON.stringify(root.coords)) return;
            let v = null;
            try { v = xhr.status === 200 ? A.parse(JSON.parse(xhr.responseText), scale) : null; } catch (e) { v = null; }
            root.error = v ? "" : xhr.status === 200 ? "format" : "network";
            if (v) {
                if (root.fetchedFor !== forCoords) root.now = ({});
                root.now = Object.assign({}, root.now, { [scale]: v });
                root.fetchedFor = forCoords;
            }
            root.fetchedAt = Object.assign({}, root.fetchedAt, { [scale]: Date.now() });
        };
        xhr.open("GET", u);
        xhr.send();
    }
    // a new city: fetch again for every scale shown
    onCoordsKeyChanged: { for (const s of Object.keys(scales)) refresh(s); }
    Timer {
        interval: 60000
        repeat: true
        running: Object.keys(root.scales).length > 0
        onTriggered: { for (const s of Object.keys(root.scales)) root.refreshIfStale(s); }
    }
}
