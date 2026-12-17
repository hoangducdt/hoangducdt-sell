pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/autoloc.js" as A
import "../lib/proc.js" as Proc

// 6.112.2: where the machine is, from its public IP (lib/autoloc.js; location.auto, off by default:
// the IP goes to ipinfo.io / ipapi.co) — the weather's place (location.weather) and the time zone
// (location.timezone: off | ask | auto). Looked up when turned on, every 3 h and when the network comes
// back; only while the location switch (services/Location.qml) is not off.
Singleton {
    id: root

    readonly property bool on: A.allowed(Config.get("location.auto", false), Location.available, Location.enabled)
    readonly property string tzMode: String(Config.get("location.timezone", "ask"))
    property var found: null             // { city, country, lat, lon, timezone } | null
    property string error: ""
    property real lookedAt: 0
    property var tried: []               // zones asked / set this session
    // the weather's place, when it follows the location
    readonly property var weatherPlace: on && Config.get("location.weather", true) === true && found ? found : null

    onOnChanged: if (on) soon.restart(); else { found = null; error = ""; }
    // turned on by the user while the location switch is off: turn the switch on too (only on the change —
    // the switch turned off later stays off and stops the lookups)
    readonly property bool wanted: Config.get("location.auto", false) === true
    onWantedChanged: if (wanted && Location.available && !Location.enabled) Location.toggle()
    Timer { id: soon; interval: 3000; onTriggered: root.lookup() }
    Timer { interval: A.EVERY_MS; repeat: true; running: root.on; onTriggered: root.lookup() }
    readonly property bool online: Network.connected
    onOnlineChanged: if (on && online && Date.now() - lookedAt > 60000) soon.restart()
    onTzModeChanged: { tried = []; check(); }

    function lookup(): void {
        if (!on) return;
        lookedAt = Date.now();
        ask(0);
    }
    function ask(i: int): void {
        const xhr = new XMLHttpRequest();
        xhr.onreadystatechange = () => {
            if (xhr.readyState !== XMLHttpRequest.DONE) return;
            let r = null;
            try { r = xhr.status === 200 ? A.parse(JSON.parse(xhr.responseText)) : null; } catch (e) { r = null; }
            if (!root.on) return;
            if (r) { root.found = r; root.error = ""; root.check(); }
            else if (i + 1 < A.URLS.length) root.ask(i + 1);
            else root.error = I18n.tr("Không tra được vị trí (mạng?)");
        };
        xhr.open("GET", A.URLS[i]);
        xhr.send();
    }
    // the zone: set it, or ask with a notification button (zones read first: SysTime.refresh)
    function check(): void {
        if (!found?.timezone || tzMode === "off") return;
        if (!SysTime.zones.length) { SysTime.refresh(); zonesWait.restart(); return; }
        const act = A.tzAction(tzMode, found.timezone, SysTime.timezone, SysTime.zones, tried);
        if (act === "none") return;
        tried = tried.concat([found.timezone]);
        if (act === "set") SysTime.setTimezone(found.timezone);
        else if (!asker.running) {
            asker.zone = found.timezone;
            asker.command = Proc.run(Proc.notifyArgv(I18n.tr("Múi giờ có vẻ đã đổi"),
                I18n.tr("Vị trí hiện tại: %1 — múi giờ %2 (đang dùng %3)").arg(found.city || found.country).arg(found.timezone).arg(SysTime.timezone),
                { icon: "preferences-system-time", actions: ["set=" + I18n.tr("Đổi sang %1").arg(found.timezone)] }));
            asker.running = true;
        }
    }
    Timer { id: zonesWait; interval: 2000; onTriggered: if (SysTime.zones.length) root.check() }
    Process {
        id: asker
        property string zone: ""
        stdout: StdioCollector { onStreamFinished: if (text.trim() === "set") SysTime.setTimezone(asker.zone) }
    }
}
