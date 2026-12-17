import QtQuick
import Quickshell
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/barslider.js" as BS

// 6.93: a slider always on the bar — volume, mic, this screen's brightness or the keyboard backlight
// (one bar module each: slider-volume / slider-mic / slider-brightness / slider-kbd, lib/barslider.js).
// Drag or click the track, scroll anywhere on it; the icon mutes (volume, mic) or opens its panel.
StyledRect {
    id: root

    property string modId: ""
    readonly property var spec: BS.KINDS[modId] ?? BS.KINDS["slider-volume"]
    readonly property string kind: spec.kind
    readonly property string barScreen: QsWindow.window?.screen?.name ?? ""
    readonly property var barS: Theme.barFor(root.barScreen)
    readonly property bool vertical: Theme.barVerticalFor(root.barScreen)
    readonly property real thick: root.barS.height - Theme.padding.normal
    readonly property real trackLen: BS.length(Config.get("bar.sliderLength", 90))

    readonly property bool shown: kind === "volume" ? Audio.ready
        : kind === "mic" ? !!Audio.source?.audio
        : kind === "brightness" ? Brightness.get(root.barScreen) >= 0
        : KbdLight.available
    visible: shown
    readonly property bool muted: kind === "volume" ? Audio.muted : kind === "mic" ? Audio.micMuted : false
    readonly property real value: kind === "volume" ? Audio.volume / Math.max(0.01, Audio.maxVolume)
        : kind === "mic" ? Audio.micVolume
        : kind === "brightness" ? Math.max(0, Brightness.get(root.barScreen)) / 100
        : KbdLight.available ? KbdLight.devs[0].cur / KbdLight.devs[0].max : 0
    function setValue(f: real): void {
        if (kind === "volume") Audio.setVolume(f * Audio.maxVolume);
        else if (kind === "mic") Audio.setMicVolume(f);
        else if (kind === "brightness") Brightness.set(root.barScreen, Math.round(f * 100), true);
        else if (KbdLight.available) KbdLight.set(BS.kbdLevel(f, KbdLight.devs[0].max));
    }
    readonly property string icon: kind === "volume" ? Audio.icon()
        : kind === "mic" ? (Audio.micMuted ? "mic_off" : "mic")
        : spec.icon

    implicitWidth: vertical ? thick : iconBox.width + trackLen + Theme.padding.normal * 2 + Theme.spacing.small
    implicitHeight: vertical ? iconBox.height + trackLen + Theme.padding.normal * 2 + Theme.spacing.small : thick
    radius: Theme.rounding.full
    color: Theme.colors.m3surfaceContainerHighest

    Item {
        id: iconBox
        width: root.barS.iconSize + 4
        height: width
        x: root.vertical ? (root.width - width) / 2 : Theme.padding.normal
        y: root.vertical ? root.height - height - Theme.padding.normal : (root.height - height) / 2
        MaterialIcon {
            anchors.centerIn: parent
            icon: root.icon
            font.pixelSize: root.barS.iconSize
            color: root.muted ? Theme.colors.m3outline : Theme.colors.m3onSurface
        }
        StateLayer {
            radius: width / 2
            onActivated: m => {
                if (root.kind === "volume") Audio.toggleMute();
                else if (root.kind === "mic") Audio.toggleMicMute();
                else ShellState.toggle("syspanel", root.barScreen);
            }
        }
    }

    // the track: the whole length past the icon (thin line, filled part, knob)
    Item {
        id: track
        x: root.vertical ? 0 : iconBox.x + iconBox.width + Theme.spacing.small
        y: root.vertical ? Theme.padding.normal : 0
        width: root.vertical ? root.width : root.trackLen
        height: root.vertical ? root.trackLen : root.height
        readonly property real len: root.vertical ? height : width
        readonly property real v: Math.max(0, Math.min(1, area.pressed ? area.dragFrac : root.value))
        StyledRect {
            anchors.centerIn: parent
            width: root.vertical ? 4 : track.width
            height: root.vertical ? track.height : 4
            radius: 2
            color: Theme.colors.m3outlineVariant
        }
        StyledRect {
            x: root.vertical ? (track.width - width) / 2 : 0
            y: root.vertical ? track.height * (1 - track.v) : (track.height - height) / 2
            width: root.vertical ? 4 : track.width * track.v
            height: root.vertical ? track.height * track.v : 4
            radius: 2
            color: root.muted ? Theme.colors.m3outline : Theme.colors.m3primary
        }
        StyledRect {
            width: 10; height: 10; radius: 5
            x: root.vertical ? (track.width - width) / 2 : track.width * track.v - width / 2
            y: root.vertical ? track.height * (1 - track.v) - height / 2 : (track.height - height) / 2
            color: root.muted ? Theme.colors.m3outline : Theme.colors.m3primary
        }
        MouseArea {
            id: area
            anchors.fill: parent
            property real dragFrac: 0
            cursorShape: Qt.PointingHandCursor
            function apply(mx: real, my: real): void {
                dragFrac = BS.fracAt(root.vertical ? my : mx, track.len, root.vertical);
                root.setValue(dragFrac);
            }
            onPressed: m => apply(m.x, m.y)
            onPositionChanged: m => { if (pressed) apply(m.x, m.y); }
        }
    }
    WheelStepper {
        onStep: d => root.setValue(BS.wheel(root.value, d > 0 ? 1 : -1))
    }
    HoverHandler { id: hover }
    BarInfo { target: root; hovered: hover.hovered && !area.pressed; title: I18n.tr(root.spec.label); rows: [{ label: I18n.tr(root.spec.label), value: Math.round(root.value * 100) + " %", progress: root.value }] }
}
