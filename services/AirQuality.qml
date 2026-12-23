pragma Singleton
import QtQuick
import Quickshell
import qs.config
import qs.components
import "../lib/aqi.js" as A

Singleton {
    id: root

    readonly property var coords: Config.get("weather.coords", null)
    readonly property string coordsKey: JSON.stringify(coords)
    property var now: ({})
    property string error: ""
    property var scales: ({})
    property var fetchedAt: ({})
    property string fetchedFor: ""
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
            if (v) retry.succeeded(); else if (root.error === "network") retry.failed();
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
    RetryLater { id: retry; active: Object.keys(root.scales).length > 0; onDue: { for (const s of Object.keys(root.scales)) root.refresh(s); } }
    onCoordsKeyChanged: { for (const s of Object.keys(scales)) refresh(s); }
    Timer {
        interval: 60000
        repeat: true
        running: Object.keys(root.scales).length > 0
        onTriggered: { for (const s of Object.keys(root.scales)) root.refreshIfStale(s); }
    }
}
