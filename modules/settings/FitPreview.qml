import QtQuick
import QtQuick.Effects
import qs.theme

Item {
    id: root

    property string fit: "cover"
    property string source: ""
    clip: true

    Rectangle { anchors.fill: parent; color: "black" }
    Image {
        id: bg
        anchors.fill: parent
        visible: false
        source: root.fit === "blur" ? root.source : ""
        fillMode: Image.PreserveAspectCrop
        asynchronous: true
        sourceSize: Qt.size(64, 64)
    }
    MultiEffect {
        anchors.fill: parent
        visible: root.fit === "blur" && bg.status === Image.Ready
        source: bg
        blurEnabled: true; blur: 1.0; blurMax: 24
        brightness: -0.06
    }
    Image {
        anchors.fill: parent
        source: root.source
        fillMode: root.fit === "cover" ? Image.PreserveAspectCrop : Image.PreserveAspectFit
        asynchronous: true
        sourceSize: Qt.size(320, 320)
    }
}
