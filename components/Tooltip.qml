import QtQuick
import Quickshell
import qs.theme

// A tooltip for `target`: after a short hover, a small popup (its own surface, so it is never
// clipped by a thin bar or a panel's edge) below the target — flipped above / slid along by the
// compositor when there is no room. Nothing exists until it is shown.
Loader {
    id: root

    required property Item target
    property string text: ""
    property bool hovered: false       // bind to the target's hover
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
        implicitHeight: bubble.height
        color: "transparent"
        visible: true
        mask: Region {}                // never takes the pointer

        Rectangle {
            id: bubble
            width: Math.min(label.implicitWidth, 320) + 16
            height: label.implicitHeight + 10
            radius: Theme.rounding.small
            color: Theme.colors.m3inverseSurface
            Text {
                id: label
                x: 8; y: 5
                width: Math.min(implicitWidth, 320)
                text: root.text
                wrapMode: Text.Wrap
                color: Theme.colors.m3inverseOnSurface
                font.family: Theme.fontFamily
                font.pixelSize: Theme.fontSize.small
            }
        }
    }
}
