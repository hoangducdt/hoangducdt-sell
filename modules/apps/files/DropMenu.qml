import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

Item {
    id: root

    property var items: []
    property point at: Qt.point(0, 0)
    signal picked(string key)
    signal closed()

    function show(list: var, p: point): void {
        items = list;
        at = p;
        visible = true;
        forceActiveFocus();
    }
    function hide(): void { visible = false; closed(); }

    visible: false
    anchors.fill: parent
    Keys.onEscapePressed: hide()

    MouseArea {
        anchors.fill: parent
        acceptedButtons: Qt.AllButtons
        onPressed: root.hide()
    }
    StyledRect {
        x: Math.min(root.at.x, root.width - width - Theme.spacing.small)
        y: Math.min(root.at.y, root.height - height - Theme.spacing.small)
        width: 240
        height: col.implicitHeight + Theme.padding.small * 2
        radius: Theme.rounding.normal
        color: Theme.colors.m3surfaceContainerHigh
        MouseArea { anchors.fill: parent }
        ColumnLayout {
            id: col
            anchors { left: parent.left; right: parent.right; top: parent.top; margins: Theme.padding.small }
            spacing: 0
            Repeater {
                model: root.items
                Item {
                    id: slot
                    required property var modelData
                    Layout.fillWidth: true
                    implicitHeight: modelData.sep ? 9 : row.implicitHeight
                    Rectangle { visible: !!slot.modelData.sep; anchors.centerIn: parent; width: parent.width - 8; height: 1; color: Theme.colors.m3outlineVariant }
                    MenuRow {
                        id: row
                        visible: !slot.modelData.sep
                        width: parent.width
                        label: slot.modelData.text ?? I18n.tr(slot.modelData.label || "")
                        check: slot.modelData.sep ? -1 : slot.modelData.check
                        radio: !!slot.modelData.radio
                        dim: !!slot.modelData.dim
                        onActivated: if (!slot.modelData.dim) { root.hide(); root.picked(slot.modelData.key); }
                    }
                }
            }
        }
    }
}
