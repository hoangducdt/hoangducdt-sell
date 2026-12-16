import QtQuick
import QtQuick.Effects
import qs.components

// 6.73.1: a sticker — an emoji (or a few letters) or a picture, tilted, with a soft drop shadow.
Item {
    id: root
    required property Item body
    readonly property string path: body.op("path") ?? ""

    Item {
        id: art
        anchors.centerIn: parent
        width: Math.min(root.width, root.height) * 0.86
        height: width
        rotation: root.body.op("tilt") ?? 0
        layer.enabled: root.body.op("shadow") !== false
        layer.effect: MultiEffect { shadowEnabled: true; shadowColor: Qt.rgba(0, 0, 0, 0.45); shadowBlur: 0.6; shadowVerticalOffset: 4; shadowHorizontalOffset: 2 }
        Image {
            anchors.fill: parent
            visible: root.path !== ""
            source: root.path ? "file://" + root.path : ""
            fillMode: Image.PreserveAspectFit
            asynchronous: true
            sourceSize: Qt.size(width * 2, height * 2)
        }
        StyledText {
            anchors.centerIn: parent
            visible: root.path === ""
            text: root.body.op("emoji") || "🌸"
            // an emoji fills the box; longer text shrinks to fit
            font.pixelSize: art.height * 0.8 / Math.max(1, Math.ceil([...text].length / 2))
            color: root.body.pal.m3primary
        }
    }
}
