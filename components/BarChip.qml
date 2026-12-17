import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import qs.theme
import qs.services

// Small bar pill: icon + label. Always filled so neighbouring chips look alike
// (`active` = primary, otherwise a tonal surface pill).
StyledRect {
    id: root
    // the screen of the bar this sits in ("" outside a bar: the common values)
    readonly property string barScreen: QsWindow.window?.screen?.name ?? ""
    readonly property var barS: Theme.barFor(root.barScreen)   // this screen's bar sizes (3.18.4)

    property string icon
    property string fallback: ""
    property string image: ""            // an image (an app's icon file) in place of the Material icon
    property string text: ""
    property bool active: false
    property bool interactive: true      // false: only shows something (no hover, no click)
    property color foreground: Theme.colors.m3onPrimary     // icon and text while active
    property int maxTextWidth: 140
    property Component trailing: null    // something after the label (6.43.1: a custom module's graph)
    // vertical bar: a column (icon over a short label; the label only when it fits the bar)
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
        rows: root.vertical ? -1 : 1
        columns: root.vertical ? 1 : -1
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
        disabled: !root.interactive
        color: root.active ? root.foreground : Theme.colors.m3onSurface
        onActivated: m => {
            Sounds.play("click");
            root.clicked(m);
        }
    }
}
