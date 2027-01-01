import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import qs.theme
import qs.services

StyledRect {
    id: root
    readonly property string barScreen: QsWindow.window?.screen?.name ?? ""
    readonly property var barS: Theme.barFor(root.barScreen)

    property string icon
    property string fallback: ""
    property string image: ""
    property string text: ""
    property bool active: false
    property bool interactive: true
    property int buttons: Qt.LeftButton
    property color foreground: Theme.colors.m3onPrimary
    property int maxTextWidth: 140
    property Component trailing: null
    property bool vertical: Theme.barVerticalFor(root.barScreen)
    readonly property real thick: root.barS.height - Theme.padding.normal
    readonly property bool textFits: !vertical || label.implicitWidth <= thick + Theme.padding.small
    signal clicked(var mouse)

    implicitHeight: vertical ? row.implicitHeight + Theme.padding.normal * 2 : thick
    implicitWidth: vertical ? thick : row.implicitWidth + Theme.padding.normal * 2
    radius: vertical ? Math.min(width, height) / 2 : Theme.rounding.full
    color: active ? Theme.colors.m3primary : Theme.colors.m3surfaceContainerHighest

    GridLayout {
        id: row

        anchors.centerIn: parent
        flow: root.vertical ? GridLayout.TopToBottom : GridLayout.LeftToRight
        columns: root.vertical ? 1 : Math.max(1, children.length)
        rowSpacing: 2
        columnSpacing: Theme.spacing.small

        IconImage {
            Layout.alignment: Qt.AlignCenter
            visible: root.image !== ""
            implicitSize: root.barS.iconSize
            source: root.image
        }
        MaterialIcon {
            Layout.alignment: Qt.AlignCenter
            visible: root.icon !== "" && root.image === ""
            icon: root.icon
            fallback: root.fallback
            fill: root.active ? 1 : 0
            font.pixelSize: root.barS.iconSize
            color: root.active ? root.foreground : Theme.colors.m3onSurface
        }
        StyledText {
            id: label
            Layout.alignment: Qt.AlignCenter
            visible: root.text !== "" && root.textFits
            Layout.maximumWidth: root.maxTextWidth
            text: root.text
            size: "small"
            font.pixelSize: root.vertical ? Theme.fontSize.small - 1 : Theme.fontSize.small
            font.weight: Font.DemiBold
            color: root.active ? root.foreground : Theme.colors.m3onSurfaceVariant
        }
        Loader {
            Layout.alignment: Qt.AlignCenter
            active: root.trailing !== null
            visible: active
            sourceComponent: root.trailing
        }
    }

    StateLayer {
        tabStop: false
        disabled: !root.interactive
        acceptedButtons: root.buttons
        color: root.active ? root.foreground : Theme.colors.m3onSurface
        onActivated: m => {
            Sounds.play("click");
            root.clicked(m);
        }
    }
}
