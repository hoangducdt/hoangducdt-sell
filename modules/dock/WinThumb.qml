import QtQuick
import Quickshell
import Quickshell.Wayland
import Quickshell.Widgets
import qs.theme
import qs.services
import qs.components
import "../../lib/winthumb.js" as T

// 6.136.1: one window in a preview — a frame of its screen cut to it (when where it is is known:
// lib/winthumb.js pictureOf), else a card: its app's icon; its title and workspace below. One frame,
// taken when this is made (before the preview shows: never a picture of the preview itself).
Item {
    id: root
    required property var win
    property real boxW: 220
    property real boxH: 132
    readonly property var pic: T.pictureOf(win, Niri.workspaces, Quickshell.screens.map(s => ({ name: s.name, width: s.width, height: s.height })))
    readonly property var shot: pic ? Quickshell.screens.find(s => s.name === pic.output) ?? null : null
    readonly property var fit: pic ? T.fitRect(pic.w, pic.h, boxW, boxH) : null
    // ready to be shown: the frame came, or there is none to wait for
    readonly property bool ready: !shot || view.hasContent
    signal picked()
    // once shown, the picture is kept for the switcher (ShellState.winShots); a few tries while the
    // preview slides in (a hidden window cannot be grabbed)
    Timer {
        id: keep
        property int tries: 0
        interval: 150
        repeat: true
        running: view.hasContent && !!root.win
        onTriggered: {
            // (at the switcher's size, aspect kept: sourceSize can't shrink a grabbed image — audit 10 R1#8)
            const k = Math.min(1, 240 / picBox.width, 128 / Math.max(1, picBox.height));
            if (picBox.visible && picBox.width > 0 && picBox.grabToImage(r => ShellState.putWinShot(root.win.id, r), Qt.size(Math.max(1, Math.round(picBox.width * k)), Math.max(1, Math.round(picBox.height * k))))) { stop(); return; }
            if (++tries > 10) stop();
        }
    }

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
        // the picture: the screen's frame, scaled, cut to the window
        Item {
            id: picBox
            visible: !!root.shot && view.hasContent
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
        }
        // the card
        StyledRect {
            visible: !root.shot || !view.hasContent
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
