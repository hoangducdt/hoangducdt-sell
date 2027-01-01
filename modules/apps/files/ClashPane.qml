import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../../lib/filebrowser.js" as FB

StyledRect {
    id: root

    property string title: ""
    property var entry: ({})
    property string thumb: ""
    property string sizeText: ""
    property string note: ""
    property string when: ""
    property bool newer: false
    property bool chosen: false
    signal picked()
    signal confirmed()

    implicitHeight: body.implicitHeight + Theme.padding.normal * 2
    radius: Theme.rounding.normal
    color: chosen ? Qt.tint(Theme.colors.m3surfaceContainer, Qt.alpha(Theme.colors.m3primary, 0.1)) : Theme.colors.m3surfaceContainer
    border.width: chosen ? 2 : 1
    border.color: chosen ? Theme.colors.m3primary : Theme.colors.m3outlineVariant

    Column {
        id: body
        anchors { left: parent.left; right: parent.right; top: parent.top; margins: Theme.padding.normal }
        spacing: 4
        StyledRect {
            width: parent.width
            height: 112
            radius: Theme.rounding.small
            color: Theme.colors.m3surfaceContainerHighest
            clip: true
            SysIcon { anchors.centerIn: parent; visible: shot.status !== Image.Ready; size: 56; names: FB.iconNames(root.entry, {}); fallback: FB.icon(root.entry) }
            Image {
                id: shot
                anchors.fill: parent
                source: root.thumb ? FB.uri(root.thumb) : ""
                sourceSize: Qt.size(width * 2, height * 2)
                fillMode: Image.PreserveAspectFit
                asynchronous: true
                cache: false
            }
        }
        Item {
            width: parent.width
            height: Math.max(name.height, 24)
            StyledText { id: name; anchors.verticalCenter: parent.verticalCenter; width: parent.width - (tag.visible ? tag.width + 8 : 0); text: root.title; font.weight: Font.DemiBold; marquee: false }
            StyledRect {
                id: tag
                visible: root.newer
                anchors { right: parent.right; verticalCenter: parent.verticalCenter }
                width: tagText.implicitWidth + 14; height: 20; radius: 6
                color: Theme.colors.m3primary
                StyledText { id: tagText; anchors.centerIn: parent; text: I18n.tr("Mới hơn"); size: "small"; font.weight: Font.DemiBold; color: Theme.colors.m3onPrimary; marquee: false }
            }
        }
        StyledText { width: parent.width; text: root.sizeText + (root.note ? "  ·  " + root.note : ""); marquee: false }
        StyledText { width: parent.width; text: root.when; size: "small"; marquee: false; color: Theme.colors.m3onSurfaceVariant }
    }
    StateLayer { onActivated: root.picked() }
    TapHandler { onDoubleTapped: root.confirmed() }
}
