import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.theme
import qs.services
import qs.components

// One edge arrow (EdgeHints.qml): mapped only while that edge hides columns — no surface otherwise.
PanelWindow {
    id: win

    required property var modelData            // { screen, side: "left" | "right" }
    readonly property string out: modelData.screen.name
    readonly property bool left: modelData.side === "left"
    readonly property var ins: Theme.insetsFor(out)
    readonly property var view: Niri.viewOn(out, modelData.screen.width - ins.left - ins.right)
    readonly property var hid: view ? (left ? view.left : view.right) : null
    // (not over a fullscreen app, nor in the overview where every column is on screen)
    readonly property bool shown: hid !== null && hid.count > 0 && hid.windowId >= 0 && !Niri.overviewOpen && !Niri.fullscreenOn(out)

    screen: modelData.screen
    visible: shown
    color: "transparent"
    WlrLayershell.namespace: "sell-edgehint"
    WlrLayershell.layer: WlrLayer.Top
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    // one horizontal anchor: the layer shell centres it vertically
    anchors { left: win.left; right: !win.left }
    margins { left: ins.left + Theme.spacing.small; right: ins.right + Theme.spacing.small }
    implicitWidth: pill.width
    implicitHeight: pill.height

    onVisibleChanged: if (visible) appear.restart()

    StyledRect {
        id: pill
        width: Math.round(Theme.fontSize.large * 1.9)
        height: col.implicitHeight + Theme.spacing.small * 2
        radius: Theme.rounding.full
        color: Theme.colors.m3surfaceContainerHighest
        opacity: 0.92

        NumberAnimation on opacity { id: appear; running: false; from: 0; to: 0.92; duration: Theme.duration("fastEffects") }

        Column {
            id: col
            anchors.centerIn: parent
            MaterialIcon {
                anchors.horizontalCenter: parent.horizontalCenter
                icon: win.left ? "chevron_left" : "chevron_right"
                fallback: win.left ? "‹" : "›"
                color: Theme.colors.m3primary
            }
            StyledText {
                anchors.horizontalCenter: parent.horizontalCenter
                text: win.hid ? win.hid.count : ""
                size: "small"
                color: Theme.colors.m3onSurfaceVariant
            }
        }

        StateLayer {
            onActivated: Niri.focusWindow(win.hid.windowId)
        }
    }
}
