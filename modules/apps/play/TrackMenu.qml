import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

StyledRect {
    id: root

    property var groups: []
    property real maxHeight: 400
    property real maxWidth: 700
    readonly property real needed: groups.reduce((n, g) => n + g.width + row.spacing, -row.spacing)
    signal picked(string kind, var value)

    implicitWidth: Math.min(maxWidth, needed + Theme.padding.normal * 2)
    implicitHeight: Math.min(maxHeight, row.implicitHeight + Theme.padding.normal * 2)
    radius: Theme.rounding.normal
    color: Theme.colors.m3surfaceContainerHigh
    clip: true

    Flickable {
        anchors { fill: parent; margins: Theme.padding.normal }
        contentWidth: width
        contentHeight: row.implicitHeight
        boundsBehavior: Flickable.StopAtBounds
        Flow {
            id: row
            width: parent.width
            spacing: Theme.spacing.large
            Repeater {
                model: root.groups
                ColumnLayout {
                    id: group
                    required property var modelData
                    width: modelData.width
                    spacing: 0
                    StyledText { Layout.fillWidth: true; Layout.leftMargin: Theme.padding.normal; Layout.bottomMargin: Theme.spacing.small; text: group.modelData.title; size: "small"; color: Theme.colors.m3onSurfaceVariant; elide: Text.ElideRight }
                    Repeater {
                        model: group.modelData.rows
                        MenuRow {
                            required property var modelData
                            label: modelData.label
                            icon: modelData.icon ?? ""
                            check: modelData.icon ? -1 : modelData.on ? 1 : 0
                            radio: true
                            onActivated: root.picked(group.modelData.kind, modelData.value)
                        }
                    }
                }
            }
        }
    }
}
