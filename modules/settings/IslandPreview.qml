import QtQuick
import qs.theme
import "../bar"

// 6.132.1: a small top bar for the bar.island picker — the side groups as the style draws them, the
// centre group as a notch (hanging from the edge, fillets into it), a floating pill, or like the others.
Item {
    id: root
    property string mode: "off"
    readonly property bool styleAttached: Theme.bar.attached
    readonly property real h: 18
    readonly property real gap: styleAttached ? 0 : 4
    readonly property color fill: Theme.colors.m3surface
    clip: true

    Rectangle { anchors.fill: parent; color: Theme.colors.m3surfaceContainerHighest; radius: Theme.rounding.small }
    // side groups
    Repeater {
        model: [0, 1]
        Rectangle {
            required property int modelData
            width: root.width * 0.18
            height: root.h
            x: modelData === 0 ? (root.styleAttached ? 0 : root.gap) : root.width - width - (root.styleAttached ? 0 : root.gap)
            y: root.gap
            color: root.fill
            radius: root.styleAttached ? 6 : height / 2
            topLeftRadius: root.styleAttached ? 0 : radius
            topRightRadius: root.styleAttached ? 0 : radius
        }
    }
    // centre group
    Rectangle {
        id: mid
        readonly property bool notch: root.mode === "notch" || (root.mode === "off" && root.styleAttached)
        readonly property bool pill: root.mode === "island" || (root.mode === "off" && !root.styleAttached)
        width: root.width * (root.mode === "off" ? 0.26 : 0.34)
        height: notch ? root.h + root.gap : root.h
        x: (root.width - width) / 2
        y: notch ? 0 : (root.styleAttached ? 3 : root.gap)
        color: root.mode === "off" ? root.fill : Theme.colors.m3primaryContainer
        radius: pill ? height / 2 : 7
        topLeftRadius: notch ? 0 : radius
        topRightRadius: notch ? 0 : radius
        Fillet { visible: mid.notch; edge: "top"; after: false; r: 6; color: mid.color; x: -r; y: 0 }
        Fillet { visible: mid.notch; edge: "top"; after: true; r: 6; color: mid.color; x: mid.width; y: 0 }
        Rectangle { anchors.centerIn: parent; width: parent.width * 0.5; height: 4; radius: 2; color: Theme.colors.m3onPrimaryContainer; opacity: root.mode === "off" ? 0.3 : 0.7 }
    }
}
