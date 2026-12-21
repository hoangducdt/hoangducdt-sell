import QtQuick
import Quickshell
import qs.theme

Loader {
    id: root

    required property Item target
    property string text: ""
    property bool hovered: false
    property int delay: 600

    active: false
    onHoveredChanged: {
        if (hovered && text !== "") wait.restart();
        else { wait.stop(); active = false; }
    }
    onTextChanged: if (text === "") active = false
    Timer { id: wait; interval: root.delay; onTriggered: root.active = root.hovered && root.target.visible }

    sourceComponent: PopupWindow {
        anchor.item: root.target
        anchor.rect.x: root.target.width / 2
        anchor.rect.y: root.target.height + 4
        anchor.edges: Edges.Top
        anchor.gravity: Edges.Bottom
        anchor.adjustment: PopupAdjustment.All
        implicitWidth: bubble.width
        implicitHeight: bubble.height + 4
        color: "transparent"
        visible: true
        mask: Region {}

        Rectangle {
            id: bubble
            readonly property bool multi: label.lineCount > 1
            width: label.width + (multi ? 2 * Theme.padding.normal : 24)
            height: label.implicitHeight + (multi ? 2 * Theme.padding.small + 4 : 12)
            radius: multi ? Theme.rounding.normal : height / 2
            color: Theme.colors.m3surfaceContainerHigh
            border.width: 1
            border.color: Theme.colors.m3outlineVariant
            opacity: 0
            y: -4
            Component.onCompleted: { opacity = 1; y = 0; }
            Behavior on opacity { Anim { kind: "effects" } }
            Behavior on y { Anim { kind: "effects" } }
            Text { textFormat: Text.PlainText;
                id: label
                anchors.centerIn: parent
                width: Math.min(implicitWidth, 360)
                horizontalAlignment: Text.AlignLeft
                text: root.text
                wrapMode: Text.Wrap
                lineHeight: 1.15
                color: Theme.colors.m3onSurface
                font.family: Theme.fontFamily
                font.pixelSize: Theme.fontSize.small
            }
        }
    }
}
