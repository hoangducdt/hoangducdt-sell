import QtQuick
import Quickshell
import qs.theme
import qs.components

Item {
    id: root

    property var names: []
    property string fallback: "draft"
    property color tint: Theme.colors.m3onSurfaceVariant
    property real size: 24
    readonly property string source: {
        for (const n of names) {
            const p = Quickshell.iconPath(n, true);
            if (p) return p;
        }
        return "";
    }

    implicitWidth: size
    implicitHeight: size

    Image {
        anchors.fill: parent
        visible: root.source !== ""
        source: root.source
        sourceSize: Qt.size(root.size * 2, root.size * 2)
        fillMode: Image.PreserveAspectFit
        asynchronous: true
    }
    MaterialIcon {
        anchors.centerIn: parent
        visible: root.source === ""
        icon: root.fallback
        font.pixelSize: root.size * 0.85
        color: root.tint
    }
}
