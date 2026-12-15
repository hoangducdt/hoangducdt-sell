import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/breaks.js" as B

// 6.21.1: the full-screen break (services/Breaks.qml, breaks.overlay): every screen dimmed with what to
// do and a countdown; it closes itself at the end. "Skip" ends it, "Later" brings it back in 5 minutes;
// Esc skips (keyboard on the focused screen only).
Scope {
    Variants {
        model: Breaks.active ? Quickshell.screens : []

        PanelWindow {
            id: win
            required property ShellScreen modelData
            screen: modelData
            readonly property bool focusedScreen: modelData.name === Niri.focusedOutput || (!Niri.focusedOutput && modelData === Quickshell.screens[0])
            property real left: 0

            WlrLayershell.namespace: "sell-break"
            WlrLayershell.layer: WlrLayer.Overlay
            WlrLayershell.keyboardFocus: focusedScreen ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
            exclusionMode: ExclusionMode.Ignore
            anchors { top: true; bottom: true; left: true; right: true }
            color: "transparent"

            Timer {
                interval: 250; repeat: true; running: Breaks.active; triggeredOnStart: true
                onTriggered: win.left = (Breaks.until - Date.now()) / 1000
            }

            Rectangle {
                anchors.fill: parent
                color: Qt.alpha(Theme.colors.m3scrim, 0.82)
                focus: true
                Keys.onEscapePressed: Breaks.finish()

                ColumnLayout {
                    anchors.centerIn: parent
                    spacing: Theme.spacing.large
                    MaterialIcon {
                        Layout.alignment: Qt.AlignHCenter
                        icon: Breaks.showing.indexOf("stand") >= 0 ? "directions_walk" : Breaks.showing.indexOf("water") >= 0 && Breaks.showing.length === 1 ? "water_drop" : "visibility"
                        font.pixelSize: 72
                        color: Theme.colors.m3primary
                    }
                    Repeater {
                        model: Breaks.showing
                        ColumnLayout {
                            required property string modelData
                            Layout.alignment: Qt.AlignHCenter
                            spacing: 2
                            StyledText { Layout.alignment: Qt.AlignHCenter; text: Breaks.texts[modelData]?.[0] ?? ""; font.pixelSize: 30; font.weight: Font.DemiBold; color: "#ffffff" }
                            StyledText { Layout.alignment: Qt.AlignHCenter; text: Breaks.texts[modelData]?.[1] ?? ""; color: "#e0e0e0" }
                        }
                    }
                    StyledText {
                        Layout.alignment: Qt.AlignHCenter
                        text: B.countdown(win.left)
                        font.pixelSize: 64
                        font.weight: Font.Light
                        font.features: { "tnum": 1 }
                        color: "#ffffff"
                    }
                    RowLayout {
                        Layout.alignment: Qt.AlignHCenter
                        spacing: Theme.spacing.small
                        Chip { text: I18n.tr("Để sau 5 phút"); icon: "snooze"; onClicked: Breaks.later() }
                        Chip { text: I18n.tr("Bỏ qua"); icon: "close"; onClicked: Breaks.finish() }
                    }
                }
            }
        }
    }
}
