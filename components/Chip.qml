import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services

// Filter chip: selected = filled secondary container.
StyledRect {
    id: root

    property string text
    property string icon: ""
    property bool selected: false
    property int badge: 0          // a count after the text (e.g. notifications); 0 = none
    signal clicked

    implicitHeight: 34
    implicitWidth: row.implicitWidth + Theme.padding.large * 2
    radius: Theme.rounding.full
    color: selected ? Theme.tint(Theme.colors.m3secondaryContainer) : "transparent"
    border.width: selected ? 0 : 1
    border.color: Theme.colors.m3outlineVariant

    RowLayout {
        id: row

        anchors.centerIn: parent
        spacing: Theme.spacing.small

        MaterialIcon {
            visible: root.icon !== ""
            icon: root.icon
            fill: root.selected ? 1 : 0
            font.pixelSize: Theme.fontSize.larger
            color: root.selected ? Theme.colors.m3onSecondaryContainer : Theme.colors.m3onSurfaceVariant
        }
        StyledText {
            visible: root.text !== ""
            text: I18n.tr(root.text)
            color: root.selected ? Theme.colors.m3onSecondaryContainer : Theme.colors.m3onSurfaceVariant
            font.weight: root.selected ? Font.DemiBold : Font.Normal
        }
        StyledRect {
            visible: root.badge > 0
            implicitWidth: Math.max(18, cnt.implicitWidth + 8); implicitHeight: 18; radius: 9
            color: root.selected ? Theme.colors.m3onSecondaryContainer : Theme.colors.m3primary
            StyledText {
                id: cnt
                anchors.centerIn: parent
                text: root.badge > 99 ? "99+" : root.badge
                size: "small"; font.weight: Font.Bold
                color: root.selected ? Theme.tint(Theme.colors.m3secondaryContainer) : Theme.colors.m3onPrimary
            }
        }
    }

    StateLayer {
        onActivated: {
            Sounds.play("tick");
            root.clicked();
        }
    }
}
