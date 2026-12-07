import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import qs.theme
import qs.services
import qs.components
import "../settings"
import "../../lib/binds.js" as Binds
import "../../lib/kdl.js" as Kdl

// Keyboard shortcuts at a glance: every bind in force (the shell's and the user's own), grouped,
// with a search box. Mod+/ (niri/sell.kdl), IPC `shell toggle cheatsheet`, the launcher, or the
// Shortcuts page. Esc clears the search, a second Esc closes. Built only while shown.
PanelWindow {
    id: win

    readonly property bool open: ShellState.openPanel === "cheatsheet"
    readonly property string focusedOutput: Niri.focusedOutput ?? ""
    property string pinnedOutput: ""
    onFocusedOutputChanged: if (!visible) pinnedOutput = focusedOutput
    onVisibleChanged: if (!visible) pinnedOutput = focusedOutput
    // re-read the user's config on open (it may have changed since the shell started)
    onOpenChanged: if (open) NiriConf.checkIncludes()

    visible: open || fade.opacity > 0
    screen: Quickshell.screens.find(s => s.name === (pinnedOutput || focusedOutput)) ?? Quickshell.screens[0]
    color: "transparent"
    WlrLayershell.namespace: "sell-cheatsheet"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    anchors { top: true; bottom: true; left: true; right: true }

    Item {
        id: fade
        anchors.fill: parent
        opacity: win.open ? 1 : 0
        Behavior on opacity { Anim { kind: "effects" } }

        Rectangle {
            anchors.fill: parent
            color: Theme.colors.m3scrim
            opacity: 0.55
            MouseArea { anchors.fill: parent; onClicked: ShellState.close() }
        }

        Loader {
            anchors.centerIn: parent
            active: win.visible
            sourceComponent: sheet
        }
    }

    Component {
        id: sheet

        StyledRect {
            id: card
            implicitWidth: Math.min(820, win.width - 80)
            implicitHeight: Math.min(760, win.height - 120)
            radius: Theme.rounding.large
            color: Theme.colors.m3surfaceContainer
            MouseArea { anchors.fill: parent }   // clicks inside don't close

            readonly property var items: Binds.sheetItems(Binds.listBinds(NiriConf.sellKdl, Kdl.parse), NiriConf.shellBinds.applied,
                                                          Binds.listBinds(NiriConf.userKdl, Kdl.parse))
                .map(it => Object.assign({}, it, {
                    label: it.own ? it.text : it.text ? I18n.tr(it.text).replace("%1", it.arg) : (it.command ? I18n.tr("Chạy %1").replace("%1", it.command) : ""),
                    groupLabel: I18n.tr(it.group)
                }))
            readonly property var shown: Binds.filterSheet(items, search.text)
            // a header row before each group
            readonly property var rows: {
                const out = [];
                let g = null;
                for (const it of shown) {
                    if (it.group !== g) { g = it.group; out.push({ header: true, groupLabel: it.groupLabel }); }
                    out.push(it);
                }
                return out;
            }

            Component.onCompleted: search.field.forceActiveFocus()

            ColumnLayout {
                anchors.fill: parent
                anchors.margins: Theme.padding.large
                spacing: Theme.spacing.normal

                RowLayout {
                    Layout.fillWidth: true
                    spacing: Theme.spacing.normal
                    MaterialIcon { icon: "keyboard"; font.pixelSize: 26; color: Theme.colors.m3primary }
                    StyledText { text: I18n.tr("Phím tắt"); size: "large"; color: Theme.colors.m3onSurface }
                    Item { Layout.fillWidth: true }
                    StyledText {
                        text: card.shown.length + " / " + card.items.length
                        size: "small"
                        color: Theme.colors.m3onSurfaceVariant
                    }
                }

                SearchField {
                    id: search
                    Layout.fillWidth: true
                    placeholder: I18n.tr("Tìm phím hoặc việc (vd: workspace, chụp, Mod+Q)…")
                    field.Keys.onPressed: e => {
                        if (e.key === Qt.Key_Escape) { if (search.text) search.text = ""; else ShellState.close(); }
                        else if (e.key === Qt.Key_Down || e.key === Qt.Key_PageDown) list.flick(0, -1600);
                        else if (e.key === Qt.Key_Up || e.key === Qt.Key_PageUp) list.flick(0, 1600);
                        else return;
                        e.accepted = true;
                    }
                }

                ListView {
                    id: list
                    SmoothWheel { view: list }
                    Layout.fillWidth: true
                    Layout.fillHeight: true
                    clip: true
                    spacing: 4
                    boundsBehavior: Flickable.StopAtBounds
                    model: card.rows
                    delegate: Item {
                        id: row
                        required property var modelData
                        width: ListView.view.width
                        implicitHeight: modelData.header ? head.implicitHeight : bind.implicitHeight
                        StyledText {
                            id: head
                            visible: row.modelData.header === true
                            topPadding: Theme.spacing.normal
                            bottomPadding: 2
                            text: row.modelData.groupLabel
                            font.weight: Font.DemiBold
                            color: Theme.colors.m3primary
                        }
                        BindRow {
                            id: bind
                            visible: !row.modelData.header
                            width: parent.width
                            keys: row.modelData.key ?? ""
                            text: row.modelData.label ?? ""
                        }
                    }

                    StyledText {
                        anchors.centerIn: parent
                        visible: card.shown.length === 0
                        text: card.items.length ? I18n.tr("Không có phím nào khớp. Esc để xoá ô tìm.") : I18n.tr("Đang đọc cấu hình niri…")
                        color: Theme.colors.m3onSurfaceVariant
                    }
                }

                StyledText {
                    Layout.fillWidth: true
                    text: I18n.tr("Esc: xoá ô tìm / đóng · Đổi phím: Cài đặt → Phím tắt")
                    size: "small"
                    color: Theme.colors.m3onSurfaceVariant
                }
            }
        }
    }
}
