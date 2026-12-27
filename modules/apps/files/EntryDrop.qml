import QtQuick
import qs.theme
import qs.components

DropArea {
    id: root

    property string dir: ""
    property real radius: Theme.rounding.small
    signal took(var urls, string dir)

    anchors.fill: parent
    onEntered: d => { if (d.hasUrls) d.accept(Qt.CopyAction); else d.accepted = false; }
    onDropped: d => {
        if (!d.hasUrls) return;
        root.took(Array.prototype.map.call(d.urls, u => String(u)), root.dir);
        d.accept(Qt.CopyAction);
    }
    StyledRect {
        anchors.fill: parent
        visible: root.containsDrag
        radius: root.radius
        color: Qt.alpha(Theme.colors.m3primary, 0.12)
        border.width: 2
        border.color: Theme.colors.m3primary
    }
}
