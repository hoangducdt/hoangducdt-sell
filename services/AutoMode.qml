pragma Singleton
import QtQuick
import Quickshell
import qs.config
import "../lib/automode.js" as AM

Singleton {
    id: root

    readonly property string mode: Config.get("appearance.auto.mode", "off")
    readonly property var cfg: ({ mode: mode, light: Config.get("appearance.auto.light", "07:00"), dark: Config.get("appearance.auto.dark", "19:00") })
    readonly property string cfgKey: JSON.stringify(cfg)
    readonly property var where: Config.get("weather.coords", null)
    readonly property string whereKey: JSON.stringify(where)
    property string planned: ""
    property real nextAt: 0

    function update(): void {
        timer.stop();
        const p = AM.plan(new Date(), cfg, where);
        if (!p.mode) {
            planned = "";
            nextAt = 0;
            if (mode === "sun" && !where && Weather.city) Weather.refresh();
            return;
        }
        if (p.mode !== planned) {
            planned = p.mode;
            if (Config.get("appearance.mode", "dark") !== p.mode) Config.set("appearance.mode", p.mode);
        }
        nextAt = Date.now() + p.nextMs;
        timer.interval = Math.min(p.nextMs + 1000, 3600000);
        timer.start();
    }

    onCfgKeyChanged: Qt.callLater(update)
    onWhereKeyChanged: Qt.callLater(update)
    Component.onCompleted: update()
    Timer { id: timer; onTriggered: root.update() }
}
