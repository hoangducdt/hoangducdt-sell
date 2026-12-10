import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.services

// A panel / Settings closes on a click outside it: its own window catches clicks on its screen;
// this catches them on every OTHER screen (transparent, only while something is open). The open
// screen is the focused output when it opened (panels pin themselves to it the same way).
// Not for the AI panel: files are dragged into it from a file manager on another screen.
Scope {
    id: root

    readonly property bool anyOpen: !ShellState.locked && ((ShellState.openPanel !== "" && ShellState.openPanel !== "switcher" && ShellState.openPanel !== "ai") || ShellState.settingsOpen)
    property string openScreen: ""
    onAnyOpenChanged: if (anyOpen) openScreen = Niri.focusedOutput ?? ""
    Component.onCompleted: if (anyOpen) openScreen = Niri.focusedOutput ?? ""

    function closeAll(): void {
        ShellState.close();
        ShellState.settingsOpen = false;
    }

    Variants {
        model: Quickshell.screens
        PanelWindow {
            required property var modelData
            screen: modelData
            visible: root.anyOpen && root.openScreen !== "" && modelData.name !== root.openScreen
            color: "transparent"
            anchors { top: true; bottom: true; left: true; right: true }
            exclusionMode: ExclusionMode.Ignore
            WlrLayershell.namespace: "sell-outside-click"
            WlrLayershell.layer: WlrLayer.Top
            WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
            MouseArea {
                anchors.fill: parent
                acceptedButtons: Qt.AllButtons
                onPressed: root.closeAll()
            }
        }
    }
}
