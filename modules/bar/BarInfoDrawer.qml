import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import Quickshell.Wayland._BackgroundEffect
import qs.theme
import qs.services
import qs.components

// 6.155.2: a bar chip's hover info (components/BarInfo.qml) as a drawer out of the bar under the chip —
// the tray's drawer style (modules/tray/TrayDrawer.qml). One PanelWindow per screen (Variants) so
// `screen` is never reassigned while a Wayland surface is visible (Qt 6.12).
Variants {
    model: Quickshell.screens

    PanelWindow {
        id: root
        required property ShellScreen modelData

        readonly property var src: ShellState.barInfo && ShellState.barInfoScreen === modelData.name ? ShellState.barInfo : null
        readonly property bool open: src !== null && ShellState.openPanel === ""
        // (the last one shown stays drawn while the drawer slides back in)
        property var last: null
        property real lastX: 0
        onSrcChanged: if (src) { last = src; lastX = ShellState.barInfoX; }
        readonly property var s: src ?? last

        readonly property bool hovered: (root.src !== null && ShellState.barInfoHovered) || panelHover.hovered
        onHoveredChanged: if (hovered) closeTimer.stop(); else closeTimer.restart()
        Timer { id: closeTimer; interval: 300; onTriggered: if (!root.hovered && root.src) ShellState.hideBarInfo(root.src) }
        Connections {
            target: ShellState
            function onOpenPanelChanged() { if (ShellState.openPanel !== "" && root.src) ShellState.hideBarInfo(root.src); }
        }

        visible: open || card.shown
        screen: modelData
        color: "transparent"
        WlrLayershell.namespace: "sell-barinfo"
        WlrLayershell.layer: Niri.fullscreen ? WlrLayer.Overlay : WlrLayer.Top  // below the bar (bar floats over drawers)
        exclusionMode: ExclusionMode.Ignore
        BackgroundEffect.blurRegion: card.shown && Theme.transparency.enabled ? cardBlur : null
        Region { id: cardBlur; Region { regions: [card.blurShape] } }
        anchors { top: true; bottom: true; left: true; right: true }
        mask: Region { item: card.panel }

        // the card's title / hint clicked (BarInfo.openable): what the chip's click does, the card put away
        function openSource(): void {
            const src = root.s;
            if (!src) return;
            ShellState.hideBarInfo(src);
            src.opened();
        }
        function levelColor(l: string): color {
            return l === "high" ? Theme.colors.m3error : l === "warn" ? Theme.colors.m3tertiary : Theme.colors.m3primary;
        }

        EdgePanel {
            id: card
            edges: [Theme.barEdgeFor(root.modelData.name)]
            align: "at"
            at: root.src ? ShellState.barInfoX : root.lastX
            open: root.open
            padding: 0
            panelWidth: Math.max(220, Math.min(360, col.implicitWidth + Theme.padding.large * 2))
            panelHeight: Math.min(height, col.implicitHeight + Theme.padding.large * 2)

            HoverHandler { id: panelHover }

            ColumnLayout {
                id: col
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.top: parent.top
                anchors.margins: Theme.padding.large
                spacing: Theme.spacing.normal

                RowLayout {
                    Layout.fillWidth: true
                    spacing: Theme.spacing.normal
                    TapHandler {
                        enabled: root.s?.openable ?? false
                        onTapped: root.openSource()
                    }
                    HoverHandler { enabled: root.s?.openable ?? false; cursorShape: Qt.PointingHandCursor }
                    Rectangle {
                        visible: (root.s?.icon ?? "") !== ""
                        Layout.alignment: Qt.AlignTop
                        implicitWidth: 30
                        implicitHeight: 30
                        radius: Theme.rounding.full
                        color: Theme.colors.m3secondaryContainer
                        MaterialIcon {
                            anchors.centerIn: parent
                            icon: root.s?.icon ?? ""
                            font.pixelSize: 18
                            color: Theme.colors.m3onSecondaryContainer
                        }
                    }
                    ColumnLayout {
                        Layout.fillWidth: true
                        Layout.alignment: Qt.AlignVCenter
                        spacing: 1
                        StyledText {
                            Layout.fillWidth: true
                            Layout.maximumWidth: 300
                            text: root.s?.shownTitle ?? ""
                            textFormat: Text.PlainText
                            font.weight: Font.Bold
                            wrapMode: Text.Wrap
                            maximumLineCount: 3
                            elide: Text.ElideRight
                        }
                        StyledText {
                            visible: text !== ""
                            Layout.fillWidth: true
                            Layout.maximumWidth: 300
                            text: root.s?.body ?? ""
                            textFormat: Text.PlainText
                            size: "small"
                            color: Theme.colors.m3onSurfaceVariant
                            wrapMode: Text.Wrap
                            maximumLineCount: 12
                            elide: Text.ElideRight
                        }
                    }
                }

                // (kept in place, not rebuilt on each update: a progress bar then moves smoothly — 6.159.11)
                KeyedListModel { id: rowModel }
                KeyedListModel { id: listModel }
                readonly property var rowsSrc: root.s?.cleanRows ?? []
                readonly property int listSlots: root.s?.listSlots ?? 0
                function syncRows(): void {
                    rowModel.sync(listSlots > 0 ? rowsSrc.filter(r => !r.list) : rowsSrc);
                    listModel.sync(listSlots > 0 ? rowsSrc.filter(r => r.list) : []);
                }
                onRowsSrcChanged: syncRows()
                onListSlotsChanged: syncRows()
                Component.onCompleted: syncRows()
                Component {
                    id: rowDelegate
                    ColumnLayout {
                        id: rowItem
                        required property string label
                        required property string value
                        required property real progress
                        required property string level
                        required property string note
                        Layout.fillWidth: true
                        spacing: 3
                        RowLayout {
                            Layout.fillWidth: true
                            spacing: Theme.spacing.normal
                            StyledText {
                                Layout.fillWidth: true
                                text: rowItem.label
                                textFormat: Text.PlainText
                                size: "small"
                                color: Theme.colors.m3onSurfaceVariant
                                elide: Text.ElideRight
                            }
                            StyledText {
                                text: rowItem.value
                                textFormat: Text.PlainText
                                size: "small"
                                font.weight: Font.DemiBold
                                color: rowItem.level === "ok" ? Theme.colors.m3onSurface : root.levelColor(rowItem.level)
                            }
                        }
                        Rectangle {
                            visible: rowItem.progress >= 0
                            Layout.fillWidth: true
                            implicitHeight: 6
                            radius: 3
                            color: Theme.colors.m3surfaceContainerHighest
                            Rectangle {
                                width: parent.width * Math.max(0, rowItem.progress)
                                height: parent.height
                                radius: parent.radius
                                color: root.levelColor(rowItem.level)
                                Behavior on width { Anim { kind: "effects" } }
                            }
                        }
                        StyledText {
                            visible: rowItem.note !== ""
                            text: rowItem.note
                            textFormat: Text.PlainText
                            font.pixelSize: Theme.fontSize.small - 1
                            color: Theme.colors.m3outline
                        }
                    }
                }
                Repeater { model: rowModel; delegate: rowDelegate }
                // the fixed list: always listSlots rows tall, rows going and coming inside it
                FontMetrics { id: rowFm; font.pixelSize: Theme.fontSize.small }
                Item {
                    visible: parent.listSlots > 0
                    Layout.fillWidth: true
                    implicitHeight: parent.listSlots * (Math.ceil(rowFm.height) + 9) + (parent.listSlots - 1) * listCol.spacing
                    clip: true
                    ColumnLayout {
                        id: listCol
                        width: parent.width
                        spacing: Theme.spacing.normal
                        Repeater { model: listModel; delegate: rowDelegate }
                    }
                }

                // (a grid of equal buttons, two a row — a Flow of buttons each as wide as its words looked
                // untidy: every button one size. 6.159.8.2 / 6.159.11.2)
                GridLayout {
                    id: actionGrid
                    readonly property int count: (root.s?.actions ?? []).length
                    visible: count > 0
                    Layout.fillWidth: true
                    columns: count === 1 ? 1 : 2
                    uniformCellWidths: true
                    columnSpacing: Theme.spacing.small
                    rowSpacing: Theme.spacing.small
                    Repeater {
                        model: root.s?.actions ?? []
                        StyledRect {
                            id: btn
                            required property var modelData
                            required property int index
                            Layout.fillWidth: true
                            implicitHeight: 32
                            implicitWidth: btnRow.implicitWidth + Theme.padding.large * 2
                            radius: Theme.rounding.full
                            color: Theme.colors.m3primary
                            RowLayout {
                                id: btnRow
                                anchors.centerIn: parent
                                spacing: Theme.spacing.small
                                MaterialIcon { visible: (btn.modelData.icon ?? "") !== ""; icon: btn.modelData.icon ?? ""; font.pixelSize: 16; color: Theme.colors.m3onPrimary }
                                StyledText { text: btn.modelData.label ?? ""; size: "small"; color: Theme.colors.m3onPrimary; font.weight: Font.DemiBold }
                            }
                            StateLayer {
                                radius: btn.radius
                                color: Theme.colors.m3onPrimary
                                onActivated: root.s?.triggered(btn.index)
                            }
                        }
                    }
                }

                RowLayout {
                    id: hintRow
                    visible: (root.s?.hint ?? "") !== ""
                    Layout.fillWidth: true
                    spacing: Theme.spacing.small
                    readonly property bool live: root.s?.openable ?? false
                    TapHandler { enabled: hintRow.live; onTapped: root.openSource() }
                    HoverHandler { id: hintHover; enabled: hintRow.live; cursorShape: Qt.PointingHandCursor }
                    MaterialIcon { icon: hintRow.live ? "open_in_new" : "mouse"; font.pixelSize: 14; color: hintRow.live ? Theme.colors.m3primary : Theme.colors.m3outline }
                    StyledText {
                        font.underline: hintHover.hovered
                        Layout.fillWidth: true
                        Layout.maximumWidth: 300
                        text: root.s?.hint ?? ""
                        textFormat: Text.PlainText
                        font.pixelSize: Theme.fontSize.small - 1
                        color: hintRow.live ? Theme.colors.m3primary : Theme.colors.m3outline
                        wrapMode: Text.Wrap
                    }
                }
            }
        }
    }
}
