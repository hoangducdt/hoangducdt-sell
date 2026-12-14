pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.config
import qs.components
import "../lib/idledim.js" as D

// Screen off (and optional suspend) after inactivity. Respects app idle-inhibitors
// and, optionally, playing media. `caffeine` keeps the screen on manually.
Singleton {
    id: root

    property bool caffeine: false
    readonly property bool mediaPlaying: Media.players.some(p => p.isPlaying)
    readonly property bool active: Config.get("idle.enabled", true) && !caffeine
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
        active: root.caffeine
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
