import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.components

ColumnLayout {
    id: root
    property var items: []
    property string hint: ""
    spacing: 4

    Flow {
        Layout.fillWidth: true
        spacing: Theme.spacing.large
        Repeater {
            model: root.items.length
            Column {
                id: cell
                required property int index
                readonly property var item: root.items[index]
                StyledText { text: cell.item.label; size: "small"; color: Theme.colors.m3onSurfaceVariant }
                StyledText {
                    animateColor: false
                    text: cell.item.ms === null ? "—" : cell.item.ms + (cell.item.unit ?? " ms")
                    font.family: Theme.monoFamily ?? Theme.fontFamily
                }
                StyledText { visible: cell.item.note !== ""; text: cell.item.note; size: "small"; color: Theme.colors.m3outline }
            }
        }
    }
    StyledText { visible: root.hint !== ""; Layout.fillWidth: true; wrapMode: Text.Wrap; text: root.hint; size: "small"; color: Theme.colors.m3outline }
}
