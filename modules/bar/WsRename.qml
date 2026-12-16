import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import qs.theme
import qs.services
import qs.components
import "../../lib/wsname.js" as W
import "../../lib/wsops.js" as O

// 6.58: the menu of the workspace right-clicked on the bar (ShellState.showWsRename): its name (Enter:
// named through niri, lib/wsname.js; empty = name removed) and, 6.60.1, close its windows or kill their
// processes (lib/wsops.js; kill asks for a second click).
PanelWindow {
    id: win

    readonly property bool open: ShellState.openPanel === "wsrename"
    readonly property var ws: Niri.workspaces.find(w => w.id === ShellState.wsMenuId)
                              ?? Niri.workspacesFor(ShellState.panelScreen).find(w => w.is_active) ?? null
    readonly property var wins: ws ? Niri.windowsOn(ws.id) : []
    property bool killArmed: false
    readonly property string problem: ws ? W.check(Niri.workspaces, ws.id, field.text) : ""

    function close(): void { if (open) ShellState.close(); }
    function apply(): void {
        if (!ws || problem) return;
        if (field.text !== (ws.name ?? "")) Quickshell.execDetached(W.argv(ws.output, ws.idx, field.text));
        close();
    }
    function closeAll(): void {
        const a = O.closeArgv(wins);
        if (a) Quickshell.execDetached(a);
        close();
    }
    function kill(): void {
        if (!killArmed) { killArmed = true; return; }
        const a = O.killArgv(wins, 0);   // (the shell has no window of its own)
        if (a) Quickshell.execDetached(a);
        close();
    }
    onOpenChanged: if (open) { field.text = ws?.name ?? ""; killArmed = false; focusLater.restart(); }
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
                text: I18n.tr("Workspace %1").arg(win.ws?.idx ?? "")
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
            MenuRow {
                visible: win.wins.length > 0
                Layout.fillWidth: true
                icon: "close"
                label: I18n.tr("Đóng cửa sổ (%1)").arg(win.wins.length)
                onActivated: win.closeAll()
            }
            MenuRow {
                visible: win.wins.length > 0
                Layout.fillWidth: true
                icon: "dangerous"
                danger: true
                label: win.killArmed ? I18n.tr("Bấm lần nữa để buộc tắt") : I18n.tr("Buộc tắt (kill)")
                onActivated: win.kill()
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
