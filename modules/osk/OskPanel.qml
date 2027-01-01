import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import qs.theme
import qs.services
import qs.components
import "../../lib/osk.js" as O

PanelWindow {
    ScaleRepaint {}
    id: win
    readonly property string followOutput: Niri.focusedOutput ?? ""
    property string pinnedOutput: followOutput
    onFollowOutputChanged: if (!visible) pinnedOutput = followOutput
    onVisibleChanged: if (!visible) pinnedOutput = followOutput
    screen: Quickshell.screens.find(s => s.name === (pinnedOutput || followOutput)) ?? Quickshell.screens[0]
    visible: Osk.open
    color: "transparent"
    WlrLayershell.namespace: "sell-osk"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
    anchors { left: true; right: true; bottom: true }
    readonly property real unit: Math.max(36, Math.min(64, (screen.width - 40) / 15.5))
    implicitHeight: card.implicitHeight
    exclusiveZone: implicitHeight
    Binding { target: Osk; property: "panelHeight"; value: win.implicitHeight; when: win.visible }
    Binding { target: Osk; property: "panelOutput"; value: win.screen ? win.screen.name : ""; when: win.visible }

    StyledRect {
        id: card
        anchors.fill: parent
        implicitHeight: col.implicitHeight + Theme.padding.normal * 2
        color: Osk.sink ? Theme.colors.m3surfaceContainer : Theme.tint(Theme.colors.m3surfaceContainer)
        ColumnLayout {
            id: col
            anchors.centerIn: parent
            spacing: 6
            StyledText {
                Layout.alignment: Qt.AlignHCenter
                visible: !Osk.available && !Osk.sink
                text: I18n.tr("Cần cài wtype để gõ phím")
                size: "small"
                color: Theme.colors.m3error
            }
            Repeater {
                model: O.ROWS
                Row {
                    required property var modelData
                    Layout.alignment: Qt.AlignHCenter
                    spacing: 6
                    Repeater {
                        model: parent.modelData
                        StyledRect {
                            id: key
                            required property var modelData
                            readonly property bool held: !!modelData.mod && !!Osk.mods[modelData.mod]
                            width: win.unit * (modelData.w ?? 1) + 6 * ((modelData.w ?? 1) - 1)
                            height: win.unit * 0.82
                            radius: Theme.rounding.small
                            color: held ? Theme.colors.m3primary
                                 : modelData.c && modelData.c !== " " ? Theme.tint(Theme.colors.m3surfaceContainerHighest)
                                 : Theme.tint(Theme.colors.m3secondaryContainer)
                            StyledText {
                                anchors.centerIn: parent
                                text: O.label(key.modelData, Osk.mods)
                                color: key.held ? Theme.colors.m3onPrimary : Theme.colors.m3onSurface
                                font.pixelSize: Math.round(win.unit * 0.3)
                            }
                            StateLayer { tabStop: false; onActivated: Osk.press(key.modelData) }
                        }
                    }
                }
            }
        }
    }
}
