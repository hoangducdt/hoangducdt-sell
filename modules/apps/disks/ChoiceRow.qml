import QtQuick
import qs.theme
import qs.services
import qs.components

Column {
    id: root

    property string title: ""
    property var choices: []
    property var value
    signal picked(var id)

    width: parent ? parent.width : 0
    spacing: Theme.spacing.small
    StyledText { visible: root.title !== ""; text: root.title; size: "small"; color: Theme.colors.m3onSurfaceVariant }
    Flow {
        width: parent.width
        spacing: 6
        Repeater {
            model: root.choices
            Chip {
                required property var modelData
                text: modelData.label
                tooltip: modelData.hint ? I18n.tr(modelData.hint) : ""
                selected: root.value === modelData.id
                onClicked: root.picked(modelData.id)
            }
        }
    }
}
