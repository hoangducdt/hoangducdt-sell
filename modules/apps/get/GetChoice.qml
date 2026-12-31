import QtQuick
import qs.theme
import qs.components

Column {
    id: root
    property string title: ""
    property var choices: []
    property var value
    property var several: null
    property var nameOf: v => String(v)
    signal chosen(var v)
    width: parent ? parent.width : 0
    spacing: Theme.spacing.small
    StyledText { text: root.title; size: "small"; color: Theme.colors.m3onSurfaceVariant }
    Flow {
        width: parent.width
        spacing: Theme.spacing.small
        Repeater {
            model: root.choices
            Chip {
                required property var modelData
                text: root.nameOf(modelData)
                selected: root.several ? root.several.indexOf(modelData) >= 0 : root.value === modelData
                onClicked: root.chosen(modelData)
            }
        }
    }
}
