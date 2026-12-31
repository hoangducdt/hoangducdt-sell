import QtQuick
import Quickshell
import Quickshell.Wayland
import Quickshell.Widgets
import qs.theme
import qs.services
import qs.components
import "../../lib/winthumb.js" as T

Item {
    id: root
    required property var win
    property real boxW: 220
    property real boxH: 132
    readonly property var pic: own.failed ? T.pictureOf(win, Niri.workspaces, Quickshell.screens.map(s => ({ name: s.name, width: s.width, height: s.height }))) : null
    readonly property var shot: pic ? Quickshell.screens.find(s => s.name === pic.output) ?? null : null
    readonly property var fit: pic ? T.fitRect(pic.w, pic.h, boxW, boxH) : null
    readonly property bool ready: own.taken || own.failed && (!shot || cut)
    readonly property bool cut: old.item?.hasContent ?? false
    signal picked()
    implicitWidth: boxW + Theme.padding.small * 2
    implicitHeight: boxH + title.implicitHeight + sub.implicitHeight + Theme.padding.small * 3

    StyledRect {
        anchors.fill: parent
        radius: Theme.rounding.normal
        color: area.containsMouse ? Theme.colors.m3surfaceContainerHighest : "transparent"
    }
    Item {
        id: box
        x: Theme.padding.small; y: Theme.padding.small
        width: root.boxW; height: root.boxH
        WindowShot { id: own; anchors.fill: parent; win: root.win }
        Loader {
            id: old
            active: own.failed
            sourceComponent: Component {
                Item {
                    id: picBox
                    readonly property bool hasContent: !!root.shot && view.hasContent
                    visible: hasContent
                    x: root.fit?.x ?? 0; y: root.fit?.y ?? 0
                    width: root.fit?.w ?? 0; height: root.fit?.h ?? 0
                    clip: true
                    ScreencopyView {
                        id: view
                        captureSource: root.shot
                        live: false
                        x: -(root.pic?.x ?? 0) * (root.fit?.scale ?? 0)
                        y: -(root.pic?.y ?? 0) * (root.fit?.scale ?? 0)
                        width: (root.shot?.width ?? 0) * (root.fit?.scale ?? 0)
                        height: (root.shot?.height ?? 0) * (root.fit?.scale ?? 0)
                    }
                    Timer {
                        id: keep
                        property int tries: 0
                        interval: 150
                        repeat: true
                        running: view.hasContent && !!root.win
                        onTriggered: {
                            const k = Math.min(1, 240 / picBox.width, 128 / Math.max(1, picBox.height));
                            if (picBox.visible && picBox.width > 0 && picBox.grabToImage(r => ShellState.putWinShot(root.win.id, r), Qt.size(Math.max(1, Math.round(picBox.width * k)), Math.max(1, Math.round(picBox.height * k))))) { stop(); return; }
                            if (++tries > 10) stop();
                        }
                    }
                }
            }
        }
        StyledRect {
            visible: own.failed && !root.cut
            anchors.fill: parent
            radius: Theme.rounding.small
            color: Theme.colors.m3surfaceContainerHigh
            IconImage {
                anchors.centerIn: parent
                implicitSize: 48
                source: Icons.path(Apps.lookup(root.win?.app_id ?? "")?.icon ?? root.win?.app_id ?? "", "application-x-executable")
            }
        }
    }
    StyledText {
        id: title
        x: Theme.padding.small; width: root.boxW
        anchors.top: box.bottom; anchors.topMargin: Theme.padding.small
        text: root.win?.title ?? ""
        elide: Text.ElideRight
        size: "small"
        font.weight: root.win?.is_focused ? Font.Bold : Font.Normal
    }
    StyledText {
        id: sub
        x: Theme.padding.small; width: root.boxW
        anchors.top: title.bottom
        readonly property string ws: T.wsLabel(root.win, Niri.workspaces, Quickshell.screens.length)
        text: ws ? I18n.tr("Workspace %1").arg(ws) : ""
        elide: Text.ElideRight
        size: "small"
        color: Theme.colors.m3onSurfaceVariant
    }
    MouseArea {
        id: area
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onClicked: root.picked()
    }
}
