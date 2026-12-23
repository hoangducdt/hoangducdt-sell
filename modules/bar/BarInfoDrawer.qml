import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import Quickshell.Wayland._BackgroundEffect
import qs.theme
import qs.services
import qs.components

Variants {
    model: Quickshell.screens

    PanelWindow {
        id: root
        required property ShellScreen modelData

        readonly property var src: ShellState.barInfo && ShellState.barInfoScreen === modelData?.name ? ShellState.barInfo : null
        readonly property bool open: src !== null && ShellState.openPanel === ""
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
        WlrLayershell.layer: Niri.fullscreen ? WlrLayer.Overlay : WlrLayer.Top
        exclusionMode: ExclusionMode.Ignore
        BackgroundEffect.blurRegion: card.shown && Theme.transparency.enabled ? cardBlur : null
        Region { id: cardBlur; Region { regions: [card.blurShape] } }
        anchors { top: true; bottom: true; left: true; right: true }
        mask: Region { item: card.panel }

        function levelColor(l: string): color {
            return l === "high" ? Theme.colors.m3error : l === "warn" ? Theme.colors.m3tertiary : Theme.colors.m3primary;
        }

        EdgePanel {
            id: card
            edges: [Theme.barEdgeFor(root.modelData?.name ?? "")]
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
                    visible: (root.s?.hint ?? "") !== ""
                    Layout.fillWidth: true
                    spacing: Theme.spacing.small
                    MaterialIcon { icon: "mouse"; font.pixelSize: 14; color: Theme.colors.m3outline }
                    StyledText {
                        Layout.fillWidth: true
                        Layout.maximumWidth: 300
                        text: root.s?.hint ?? ""
                        textFormat: Text.PlainText
                        font.pixelSize: Theme.fontSize.small - 1
                        color: Theme.colors.m3outline
                        wrapMode: Text.Wrap
                    }
                }
            }
        }
    }
}
