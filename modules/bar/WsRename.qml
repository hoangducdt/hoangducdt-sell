import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import qs.theme
import qs.services
import qs.components
import "../../lib/wsname.js" as W

// 6.58: rename the active workspace of a screen — a right click on the bar's workspaces opens it
// (ShellState.showWsRename). Enter: named through niri (lib/wsname.js); empty = name removed.
PanelWindow {
    id: win

    readonly property bool open: ShellState.openPanel === "wsrename"
    readonly property var ws: Niri.workspacesFor(ShellState.panelScreen).find(w => w.is_active) ?? null
    readonly property string problem: ws ? W.check(Niri.workspaces, ws.id, field.text) : ""

    function close(): void { if (open) ShellState.close(); }
    function apply(): void {
        if (!ws || problem) return;
        Quickshell.execDetached(W.argv(ws.output, field.text));
        close();
    }
    onOpenChanged: if (open) { field.text = ws?.name ?? ""; focusLater.restart(); }
    Timer { id: focusLater; interval: 100; onTriggered: { field.field.forceActiveFocus(); field.field.selectAll(); } }

    visible: open || card.shown
    screen: Quickshell.screens.find(s => s.name === ShellState.panelScreen) ?? Quickshell.screens[0]
    color: "transparent"
    WlrLayershell.namespace: "sell-wsrename"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    anchors { top: true; bottom: true; left: true; right: true }

    MouseArea { anchors.fill: parent; onClicked: win.close() }
    Shortcut { sequence: "Escape"; enabled: win.open; onActivated: win.close() }

    EdgePanel {
        id: card
        edges: [Theme.barEdgeFor(ShellState.panelScreen)]
        align: "at"
        at: ShellState.castX
        open: win.open
        padding: Theme.padding.normal
        panelWidth: 300
        panelHeight: Math.min(height, col.implicitHeight + Theme.padding.normal * 2)

        ColumnLayout {
            id: col
            anchors.left: parent.left
            anchors.right: parent.right
            spacing: Theme.spacing.small

            StyledText {
                Layout.fillWidth: true
                text: I18n.tr("Đổi tên workspace ") + (win.ws?.idx ?? "")
                font.weight: Font.Bold
            }
            InputPill {
                id: field
                Layout.fillWidth: true
                implicitHeight: 36; fontSize: Theme.fontSize.normal
                placeholder: I18n.tr("Tên · để trống = bỏ tên")
                error: win.problem !== ""
                onAccepted: win.apply()
            }
            StyledText {
                visible: win.problem !== ""
                Layout.fillWidth: true
                text: win.problem === "taken" ? I18n.tr("Workspace khác đã có tên này") : I18n.tr("Tên không được chỉ là số")
                size: "small"
                color: Theme.colors.m3error
            }
        }
    }
}
