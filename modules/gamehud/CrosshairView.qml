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
    readonly property real cx: Math.round(width / 2 / zoom) * zoom
    readonly property real cy: Math.round(height / 2 / zoom) * zoom
    // the outlines as one layer: where two overlap it is not darker
    Item {
        anchors.fill: parent
        opacity: root.style.outlineOpacity
        layer.enabled: root.style.outline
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
