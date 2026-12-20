pragma Singleton
import QtQuick
import Quickshell
import qs.config
import "../lib/automode.js" as AM

// Light / dark by itself (6.1): at two times of day, or at sunrise / sunset of the weather city
// (lib/automode.js). One timer to the next switch, no polling. The mode is written only when the
// planned mode changes (a switch time passed, the setting changed, the shell started): a light / dark
// picked by hand in between stays until the next switch.
Singleton {
    id: root

    readonly property string mode: Config.get("appearance.auto.mode", "off")
    readonly property var cfg: ({ mode: mode, light: Config.get("appearance.auto.light", "07:00"), dark: Config.get("appearance.auto.dark", "19:00") })
    // (its value is a new object on every Config.set: the handler watches this — audit 10 R5#1/#2)
    readonly property string cfgKey: JSON.stringify(cfg)
    readonly property var where: Config.get("weather.coords", null)
    // (its value is a new object on every Config.set: the handler watches this — audit 10 R5#1/#2)
    readonly property string whereKey: JSON.stringify(where)
    property string planned: ""    // the mode last applied ("" = none yet / off)
    property real nextAt: 0        // ms epoch of the next switch (0 = none)

    function update(): void {
        timer.stop();
        const p = AM.plan(new Date(), cfg, where);
        if (!p.mode) {
            planned = "";
            nextAt = 0;
            // sun without coordinates: geocode the weather city once (Weather stores weather.coords)
            if (mode === "sun" && !where && Weather.city) Weather.refresh();
            return;
        }
        if (p.mode !== planned) {
            planned = p.mode;
            if (Config.get("appearance.mode", "dark") !== p.mode) Config.set("appearance.mode", p.mode);
        }
        nextAt = Date.now() + p.nextMs;
        // at most an hour: a suspend stops the clock a Timer counts with
        timer.interval = Math.min(p.nextMs + 1000, 3600000);
        timer.start();
    }

    // (deferred: update() may Config.set — synchronously inside the change of a Config-derived property
    // it was a binding loop, audit 11 R1#4)
    onCfgKeyChanged: Qt.callLater(update)
    onWhereKeyChanged: Qt.callLater(update)
    Component.onCompleted: update()
    Timer { id: timer; onTriggered: root.update() }
}
