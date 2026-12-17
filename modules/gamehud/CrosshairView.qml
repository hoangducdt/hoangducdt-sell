import QtQuick
import "../../lib/crosshair.js" as C

// 6.135: one crosshair style (lib/crosshair.js) drawn around this item's centre, `zoom` × its pixels
Item {
    id: root
    property var style: C.DEFAULT
    property real zoom: 1
    readonly property int half: C.extent(style)
    implicitWidth: half * 2 * zoom
    implicitHeight: half * 2 * zoom

    readonly property var all: C.rects(style)
    readonly property var ring: style?.ring ?? C.DEFAULT.ring
    readonly property bool hasRing: ring.show === true && ring.radius > 0 && ring.thickness > 0
    readonly property real cx: Math.round(width / 2 / zoom) * zoom
    readonly property real cy: Math.round(height / 2 / zoom) * zoom
    // the outlines as one layer: where two overlap it is not darker
    Item {
        anchors.fill: parent
        opacity: root.style.outlineOpacity
        layer.enabled: root.style.outline
        Rectangle {
            visible: root.hasRing && root.style.outline && root.style.outlineThickness > 0
            readonly property real d: (root.ring.radius * 2 + root.ring.thickness + root.style.outlineThickness * 2) * root.zoom
            x: root.cx - d / 2; y: root.cy - d / 2; width: d; height: d; radius: d / 2
            color: "transparent"
            border.width: (root.ring.thickness + root.style.outlineThickness * 2) * root.zoom
            border.color: "#000000"
            antialiasing: true
        }
        Repeater {
            model: root.all.filter(r => r.outline)
            Rectangle {
                required property var modelData
                x: root.cx + modelData.x * root.zoom; y: root.cy + modelData.y * root.zoom
                width: modelData.w * root.zoom; height: modelData.h * root.zoom
                color: "#000000"
                antialiasing: false
            }
        }
    }
    Rectangle {
        visible: root.hasRing
        readonly property real d: (root.ring.radius * 2 + root.ring.thickness) * root.zoom
        x: root.cx - d / 2; y: root.cy - d / 2; width: d; height: d; radius: d / 2
        color: "transparent"
        border.width: root.ring.thickness * root.zoom
        border.color: root.style.color
        opacity: root.ring.opacity
        antialiasing: true
    }
    Repeater {
        model: root.all.filter(r => !r.outline)
        Rectangle {
            required property var modelData
            x: root.cx + modelData.x * root.zoom; y: root.cy + modelData.y * root.zoom
            width: modelData.w * root.zoom; height: modelData.h * root.zoom
            color: root.style.color
            opacity: modelData.opacity
            antialiasing: false
        }
    }
}
