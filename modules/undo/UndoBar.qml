import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import qs.theme
import qs.services
import qs.components

// 6.76: "<what was deleted> · Hoàn tác" at the bottom centre of the focused screen for a few
// seconds after a deletion (services/Undo.qml). Only the pill takes the pointer.
PanelWindow {
    id: win
    // (the screen latched while shown, taken again once hidden: a PanelWindow whose screen changes while
    // shown breaks Qt 6.12's rule — a segfault, audit 11 R3#6; as modules/osd/Osd.qml)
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
    implicitWidth: pill.implicitWidth
    implicitHeight: pill.implicitHeight
    mask: Region { item: pill }

    StyledRect {
        id: pill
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
                // acts on the press: with Settings open (its layer has the keyboard), Qt cancels the press
                // on this keyboard-less overlay right after it lands, so `clicked` never came
                StateLayer { color: Theme.colors.m3inversePrimary; onPressedChanged: if (pressed) Undo.undo() }
                StyledText { id: ul; anchors.centerIn: parent; text: I18n.tr("Hoàn tác"); font.weight: Font.Bold; color: Theme.colors.m3inversePrimary }
            }
        }
    }
}
