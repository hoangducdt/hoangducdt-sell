import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/baractions.js" as A

// 6.62: the user's own right-click menu of a bar module (ShellState.showBarMenu; config
// bar.actions.<mod>.menu = [{ label, cmd }], lib/baractions.js): a click runs that sh command.
PanelWindow {
    id: win

    readonly property bool open: ShellState.openPanel === "barmenu"
    readonly property var entries: A.of(Config.get("bar.actions", ({})), ShellState.barMenuMod).menu ?? []

    function close(): void { if (open) ShellState.close(); }
    function run(e: var): void {
        const argv = A.menuArgv(e);
        if (argv) Quickshell.execDetached(argv);
        close();
    }

    visible: open || card.shown
    screen: Quickshell.screens.find(s => s.name === ShellState.panelScreen) ?? Quickshell.screens[0]
    color: "transparent"
    WlrLayershell.namespace: "sell-barmenu"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.OnDemand : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    anchors { top: true; bottom: true; left: true; right: true }

    MouseArea { anchors.fill: parent; acceptedButtons: Qt.AllButtons; onClicked: win.close() }
    Shortcut { sequence: "Escape"; enabled: win.open; onActivated: win.close() }

    EdgePanel {
        id: card
        edges: [Theme.barEdgeFor(ShellState.panelScreen)]
        align: "at"
        at: ShellState.castX
        open: win.open
        padding: Theme.padding.small
        panelWidth: Math.min(360, Math.max(200, col.implicitWidth + Theme.padding.small * 2))
        panelHeight: Math.min(height, col.implicitHeight + Theme.padding.small * 2)

        ColumnLayout {
            id: col
            anchors.left: parent.left
            anchors.right: parent.right
            spacing: 2
            Repeater {
                model: win.entries
                MenuRow {
                    required property var modelData
                    Layout.fillWidth: true
                    icon: "terminal"
                    label: modelData.label
                    onActivated: win.run(modelData)
                }
            }
        }
    }
}
