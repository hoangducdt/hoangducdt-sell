import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

StyledRect {
    id: root

    property string icon
    property string label
    property string sublabel: ""
    property bool avail: true
    property bool checked: false
    property bool hasDetails: false
    property string detailsIcon: "chevron_right"
    property string detailsTooltip: I18n.tr("Chi tiết")
    signal toggled
    signal details

    implicitHeight: 64
    radius: Theme.rounding.full
    color: checked ? Qt.alpha(Theme.colors.m3primary, 0.2) : Theme.colors.m3surfaceContainerHigh

    Behavior on radius {
        Anim { kind: "fastSpatial" }
    }

    StateLayer {
        color: Theme.colors.m3onSurface
        onActivated: {
            Sounds.play("toggle");
            root.toggled();
        }
    }

    RowLayout {
        anchors.fill: parent
        anchors.leftMargin: Theme.padding.large
        anchors.rightMargin: Theme.padding.small
        spacing: Theme.spacing.normal

        MaterialIcon {
            icon: root.icon
            fill: root.checked ? 1 : 0
            color: root.checked ? Theme.colors.m3primary : Theme.colors.m3onSurfaceVariant
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: 0
            StyledText {
                Layout.fillWidth: true
                text: root.label
                wrapMode: Text.Wrap
                maximumLineCount: 2
                lineHeight: 0.9
                font.weight: Font.DemiBold
                color: Theme.colors.m3onSurface
            }
            StyledText {
                Layout.fillWidth: true
                visible: text !== ""
                text: root.sublabel
                size: "small"
                color: root.checked ? Theme.colors.m3primary : Theme.colors.m3onSurfaceVariant
            }
        }
        IconButton {
            visible: root.hasDetails
            icon: root.detailsIcon
            tooltip: root.detailsTooltip
            padding: 4
            onClicked: root.details()
        }
    }
}
