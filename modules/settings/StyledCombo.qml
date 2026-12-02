import QtQuick
import QtQuick.Controls
import qs.theme
import qs.components

ComboBox {
    id: root

    implicitWidth: 240
    implicitHeight: 36
    font.family: Theme.fontFamily
    font.pixelSize: Theme.fontSize.normal

    background: StyledRect {
        radius: Theme.rounding.full
        color: Theme.tint(Theme.colors.m3surfaceContainerHighest)
    }
    contentItem: StyledText {
        leftPadding: Theme.padding.large
        rightPadding: 30
        text: root.displayText
    }
    indicator: MaterialIcon {
        x: root.width - width - Theme.padding.normal
        anchors.verticalCenter: parent.verticalCenter
        icon: "expand_more"
        font.pixelSize: Theme.fontSize.larger
    }
    delegate: ItemDelegate {
        required property var modelData
        required property int index
        width: root.width
        highlighted: root.highlightedIndex === index
        contentItem: StyledText {
            text: root.textRole ? parent.modelData[root.textRole] : parent.modelData
            color: parent.highlighted ? Theme.colors.m3onSecondaryContainer : Theme.colors.m3onSurface
        }
        background: Rectangle { color: parent.highlighted ? Theme.tint(Theme.colors.m3secondaryContainer) : "transparent"; radius: Theme.rounding.small }
    }
    popup: Popup {
        y: root.height + 4
        width: root.width
        implicitHeight: Math.min(contentItem.implicitHeight + 8, 320)
        padding: 4
        contentItem: ListView {
            clip: true
            implicitHeight: contentHeight
            model: root.popup.visible ? root.delegateModel : null
            currentIndex: root.highlightedIndex
        }
        background: StyledRect { radius: Theme.rounding.normal; color: Theme.colors.m3surfaceContainerHigh; border.width: 1; border.color: Theme.colors.m3outlineVariant }
    }
}
