import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import qs.theme
import qs.components
import qs.services

// One launcher row. modelData: { title, subtitle, icon (material), appIcon (theme), image (file) }
StyledRect {
    id: root

    required property var modelData
    required property int index
    readonly property bool selected: ListView.isCurrentItem
    signal activated(int index)
    signal menuRequested(int index)

    width: ListView.view ? ListView.view.width : 600
    implicitHeight: root.modelData.image ? 96 : 56
    radius: Theme.rounding.normal
    color: selected ? Theme.tint(Theme.colors.m3secondaryContainer) : "transparent"

    RowLayout {
        anchors.fill: parent
        anchors.leftMargin: Theme.padding.normal
        anchors.rightMargin: Theme.padding.normal
        spacing: Theme.spacing.normal

        Item {
            Layout.preferredWidth: root.modelData.image ? 120 : 36
            Layout.preferredHeight: root.modelData.image ? 80 : 36

            IconImage {
                // sized from the start, not by the layout: a 0-size first load draws SVGs huge (4.26)
                anchors.centerIn: parent
                implicitSize: 36
                visible: !!root.modelData.appIcon
                source: root.modelData.appIcon ? Icons.path(root.modelData.appIcon, "application-x-executable") : ""
            }
            MaterialIcon {
                anchors.centerIn: parent
                visible: !root.modelData.appIcon && !root.modelData.image && !root.modelData.swatch
                icon: root.modelData.icon ?? "chevron_right"
                font.pixelSize: Theme.fontSize.extraLarge
                color: root.selected ? Theme.colors.m3onSecondaryContainer : Theme.colors.m3primary
            }
            // 6.51: a colour in the clipboard, as a swatch
            Rectangle {
                anchors.centerIn: parent
                visible: !!root.modelData.swatch
                width: 30; height: 30; radius: 15
                color: root.modelData.swatch || "transparent"
                border.width: 1
                border.color: Theme.colors.m3outline
            }
            Image {
                id: preview

                property int attempt: 0
                anchors.fill: parent
                visible: !!root.modelData.image
                // The file is decoded in the background; retry a few times until it exists.
                source: root.modelData.image ? "file://" + root.modelData.image + "?" + attempt : ""
                fillMode: Image.PreserveAspectFit
                sourceSize: Qt.size(640, 640)   // a preview, not the whole picture
                asynchronous: true
                cache: false
                onStatusChanged: if (status === Image.Error && attempt < 5) retry.restart()

                Timer {
                    id: retry
                    interval: 250
                    onTriggered: preview.attempt++
                }
            }
        }

        ColumnLayout {
            Layout.fillWidth: true
            spacing: 0

            StyledText {
                Layout.fillWidth: true
                elide: Text.ElideRight
                text: root.modelData.title ?? ""
                maximumLineCount: 1        // a pinned text of several lines (6.51): the first one, cut
                size: "larger"
                font.weight: root.selected ? Font.DemiBold : Font.Normal
                color: root.selected ? Theme.colors.m3onSecondaryContainer : Theme.colors.m3onSurface
            }
            StyledText {
                Layout.fillWidth: true
                visible: text !== ""
                text: root.modelData.subtitle ?? ""
                size: "small"
                color: Theme.colors.m3onSurfaceVariant
            }
        }
    }

    MaterialIcon {
        visible: !!root.modelData.pinned
        anchors.right: parent.right
        anchors.rightMargin: Theme.padding.normal
        anchors.verticalCenter: parent.verticalCenter
        icon: "push_pin"; fill: 1
        font.pixelSize: 16
        color: Theme.colors.m3primary
    }
    StateLayer {
        radius: root.radius
        onActivated: root.activated(root.index)
    }
    MouseArea {
        anchors.fill: parent
        acceptedButtons: Qt.RightButton
        onClicked: root.menuRequested(root.index)
    }
    // 6.97: actions of the row (an image in the clipboard: open it in an editor), over the row's own click
    Row {
        visible: (root.modelData.buttons ?? []).length > 0
        anchors.right: parent.right
        anchors.rightMargin: Theme.padding.normal
        anchors.verticalCenter: parent.verticalCenter
        spacing: 2
        Repeater {
            model: root.modelData.buttons ?? []
            IconButton {
                required property var modelData
                icon: modelData.icon
                tooltip: modelData.tip ?? ""
                type: "tonal"
                onClicked: modelData.run()
            }
        }
    }
}
