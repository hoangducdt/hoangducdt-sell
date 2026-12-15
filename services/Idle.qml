pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.config
import qs.components
import "../lib/idledim.js" as D
import "../lib/caffeine.js" as Caf
import "../lib/gamemode.js" as G

// Screen off (and optional suspend) after inactivity. Respects app idle-inhibitors
// and, optionally, playing media. `caffeine` keeps the screen on manually.
Singleton {
    id: root

    property bool caffeine: false
    // 6.2: caffeine for a while (ms epoch, 0 = until turned off) — lib/caffeine.js
    property real caffeineUntil: 0
    property real now: Date.now()   // ticks each 30 s only while a limit runs (the chip's countdown)
    readonly property int caffeineLeft: Caf.minutesLeft(caffeineUntil, now)
    // …and by itself while a window of a listed app is open (idle.caffeineApps)
    readonly property bool autoCaffeine: Caf.autoWanted((Niri.windows ?? []).map(w => w.app_id), Config.get("idle.caffeineApps", []), G.matchApp)
    readonly property bool keptOn: caffeine || autoCaffeine
    function setCaffeine(on: bool, minutes: int): void {
        now = Date.now();
        caffeineUntil = on ? Caf.untilFor(minutes, now) : 0;
        caffeine = on;
    }
    function scrollCaffeine(dir: int): void {
        now = Date.now();
        const r = Caf.scroll(caffeineUntil, now, dir);
        caffeineUntil = r.until;
        caffeine = r.on;
    }
    onCaffeineChanged: if (!caffeine) caffeineUntil = 0
    Timer {
        running: root.caffeine && root.caffeineUntil > 0
        interval: 30000; repeat: true; triggeredOnStart: true
        onTriggered: {
            root.now = Date.now();
            if (root.now >= root.caffeineUntil) root.caffeine = false;
        }
    }
    readonly property bool mediaPlaying: Media.players.some(p => p.isPlaying)
    readonly property bool active: Config.get("idle.enabled", true) && !keptOn
        && !(Config.get("idle.inhibitWhenMedia", true) && mediaPlaying)
        && !Niri.fullscreen
    // the timings in force: on battery, idle.battery.* when turned on (5.79, lib/idledim.js effective)
    readonly property var timings: D.effective({
        screenOffMinutes: Config.get("idle.screenOffMinutes", 10), dimSeconds: Config.get("idle.dimSeconds", 30),
        suspendMinutes: Config.get("idle.suspendMinutes", 0), lockMinutes: Config.get("idle.lockMinutes", 0)
    }, Config.get("idle.battery", ({ enabled: false, screenOffMinutes: 5, dimSeconds: 30, suspendMinutes: 15, lockMinutes: 0 })), Battery.onBattery)
    readonly property int screenOff: timings.screenOffMinutes
    readonly property int suspendAfter: timings.suspendMinutes

    // Dim first: `dimSeconds` before the screens turn off — or before the shell locks itself
    // (idle.lockMinutes, modules/lock/Lock.qml) — fade to dark; any input cancels it (the idle
    // monitor resets). lib/idledim.js
    readonly property int dimSeconds: timings.dimSeconds
    readonly property int lockAfter: timings.lockMinutes
    readonly property bool dimming: (dimMon.isIdle && dimMon.enabled) || (lockDimMon.isIdle && lockDimMon.enabled)
    IdleWatch {
        id: dimMon
        readonly property int at: D.dimAt(root.screenOff, root.dimSeconds)
        enabled: root.active && at > 0
        timeout: Math.max(1, at)
        respectInhibitors: true
    }
    IdleWatch {
        id: lockDimMon
        readonly property int at: D.dimAt(root.lockAfter, root.dimSeconds)
        enabled: root.active && !ShellState.locked && at > 0
        timeout: Math.max(1, at)
        respectInhibitors: true
    }
    // dimming or off: the video wallpaper stops first (lib/wallpaper.js videoPaused)
    readonly property bool screensOff: offMon.enabled && offMon.isIdle
    readonly property bool blanking: dimming || screensOff
    IdleWatch {
        id: offMon
        enabled: root.active && root.screenOff > 0
        timeout: Math.max(1, root.screenOff) * 60
        respectInhibitors: true
        onIsIdleChanged: if (isIdle) Niri.powerOffMonitors()
    }
    Variants {
        model: root.dimming ? Quickshell.screens : []
        PanelWindow {
            required property ShellScreen modelData
            screen: modelData
            color: "transparent"
            WlrLayershell.namespace: "sell-dim"
            WlrLayershell.layer: WlrLayer.Overlay
            exclusionMode: ExclusionMode.Ignore
            anchors { top: true; bottom: true; left: true; right: true }
            mask: Region {}
            Rectangle {
                anchors.fill: parent
                color: "black"
                opacity: 0
                NumberAnimation on opacity { to: 0.6; duration: 2500; easing.type: Easing.InOutQuad; running: true }
            }
        }
    }
    IdleWatch {
        enabled: root.active && root.suspendAfter > 0
        timeout: Math.max(1, root.suspendAfter) * 60
        respectInhibitors: true
        onIsIdleChanged: if (isIdle) Quickshell.execDetached(["systemctl", "suspend"])
    }

    // Video wallpaper: paused after wallpaper.video.idlePauseMin minutes without input (0 = off),
    // so the GPU drops to its idle state; any input plays it again (lib/wallpaper.js videoPaused).
    readonly property int videoPauseMin: Config.get("wallpaper.video.idlePauseMin", 0)
    readonly property bool videoIdle: videoMon.enabled && videoMon.isIdle
    IdleWatch {
        id: videoMon
        enabled: root.videoPauseMin > 0
        timeout: Math.max(1, root.videoPauseMin) * 60
        respectInhibitors: true
    }

    // Caffeine: a 1px invisible surface holding an idle inhibitor.
    LazyLoader {
        active: root.keptOn
        PanelWindow {
            id: holder
            implicitWidth: 1
            implicitHeight: 1
            color: "transparent"
            anchors { top: true; left: true }
            WlrLayershell.layer: WlrLayer.Overlay
            exclusionMode: ExclusionMode.Ignore
            mask: Region {}
            IdleInhibitor {
                window: holder
                enabled: true
            }
        }
    }
}
