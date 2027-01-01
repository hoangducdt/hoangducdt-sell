import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import qs.theme
import qs.services
import qs.components

PanelWindow {
    id: win
    readonly property string followOutput: Niri.focusedOutput ?? ""
    property string pinnedOutput: followOutput
    onFollowOutputChanged: if (!visible) pinnedOutput = followOutput
    onVisibleChanged: if (!visible) pinnedOutput = followOutput
    screen: Quickshell.screens.find(s => s.name === (pinnedOutput || followOutput)) ?? Quickshell.screens[0]
    visible: Undo.showing && !!Undo.last
    color: "transparent"
    WlrLayershell.namespace: "sell-undo"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    anchors { bottom: true }
    margins.bottom: Theme.insetsFor(screen ? screen.name : "").bottom + 24
    implicitWidth: Math.min(screen ? screen.width : 640, Math.round(640 * Math.max(1, Theme.fontScale)))
    implicitHeight: pill.implicitHeight
    mask: Region { item: pill }

    StyledRect {
        id: pill
        anchors.centerIn: parent
        implicitWidth: row.implicitWidth + Theme.padding.large * 2
        implicitHeight: 48
        radius: height / 2
        color: Theme.colors.m3inverseSurface
        RowLayout {
            id: row
            anchors.centerIn: parent
            spacing: Theme.spacing.normal
            MaterialIcon { icon: "delete"; color: Theme.colors.m3inverseOnSurface }
            StyledText { text: Undo.last?.label ?? ""; color: Theme.colors.m3inverseOnSurface; Layout.maximumWidth: 420 }
            StyledRect {
                implicitWidth: ul.implicitWidth + Theme.padding.normal * 2
                implicitHeight: 34
                radius: height / 2
                color: "transparent"
                StateLayer { color: Theme.colors.m3inversePrimary; onPressedChanged: if (pressed) Undo.undo() }
                StyledText { id: ul; anchors.centerIn: parent; text: I18n.tr("Hoàn tác"); font.weight: Font.Bold; color: Theme.colors.m3inversePrimary }
            }
        }
    }
}
