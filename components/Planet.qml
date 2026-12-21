import QtQuick
import QtQuick.Layouts
import Quickshell.Widgets
import qs.theme
import qs.services

Item {
    id: root

    property real size: 54
    property string icon
    property string image: ""
    property string text: ""
    property string label
    property string sub: ""
    property string topLabel: ""
    property bool locked: false
    property bool busy: false
    property bool selected: false
    property bool connected: false
    property color connectedColor: Theme.colors.m3tertiary
    property color connectedContainer: Theme.colors.m3tertiaryContainer
    property color connectedContent: Theme.colors.m3onTertiaryContainer
    property bool accent: false
    property bool marked: false
    property bool holdable: false
    property bool running: true
    property real depth: 1
    property real hold: 0
    readonly property bool hovered: hover.hovered
    signal activated
    signal held

    width: size
    height: size
    z: depth * 10 + (selected || accent ? 5 : 0) + (hovered ? 20 : 0)
    scale: (0.8 + 0.2 * depth) * (hovered ? 1.1 : 1) * (accent ? 1.12 : 1)
    opacity: hovered || selected || accent || connected ? 1 : 0.5 + 0.5 * depth
    Behavior on scale { Anim { kind: "fastSpatial" } }

    HoverHandler { id: hover }

    WaveRing {
        anchors.centerIn: parent
        width: root.size + 18; height: width
        radius: root.size / 2 + 4
        amplitude: root.busy ? 3 : 2
        waves: 7
        duration: root.busy ? 1800 : 7000
        lineWidth: 1.6
        strokeOpacity: root.selected || root.busy || root.accent || root.connected ? 0.7 : 0.4
        color: root.selected || root.busy || root.accent ? Theme.colors.m3primary : root.connected ? root.connectedColor : Theme.colors.m3outline
        running: root.running && (root.selected || root.busy || root.accent || root.connected || root.hovered)
    }
    StyledRect {
        id: disc
        anchors.fill: parent
        radius: width / 2
        color: root.accent ? Theme.colors.m3primary
            : root.selected ? Theme.colors.m3primaryContainer
            : root.connected ? root.connectedContainer
            : root.hovered ? Theme.tint(Theme.colors.m3secondaryContainer)
            : Theme.tint(Theme.colors.m3surfaceContainerHighest)
        Rectangle {
            anchors.centerIn: parent
            width: parent.width; height: width
            radius: width / 2
            color: Qt.alpha(Theme.colors.m3primary, 0.45)
            scale: root.hold
            visible: root.hold > 0
        }
        ColumnLayout {
            anchors.centerIn: parent
            spacing: 0
            IconImage { Layout.alignment: Qt.AlignHCenter; visible: root.image !== ""; source: root.image; implicitSize: Math.round(root.size * 0.46) }
            MaterialIcon {
                renderType: Text.QtRendering
                Layout.alignment: Qt.AlignHCenter
                visible: root.image === ""
                icon: root.icon
                fill: 1
                font.pixelSize: Math.round(root.size * (root.text !== "" ? 0.36 : 0.42))
                color: root.accent ? Theme.colors.m3onPrimary : root.selected ? Theme.colors.m3onPrimaryContainer : root.connected ? root.connectedContent : Theme.colors.m3primary
            }
            StyledText {
                renderType: Text.QtRendering
                Layout.alignment: Qt.AlignHCenter
                visible: root.text !== ""
                text: root.text
                font.pixelSize: Theme.fpx(12)
                font.weight: Font.Black
                color: root.accent ? Theme.colors.m3onPrimary : Theme.colors.m3onSurface
            }
        }
    }
    Rectangle {
        visible: root.locked || root.marked
        anchors.right: parent.right; anchors.top: parent.top
        anchors.rightMargin: -2; anchors.topMargin: -2
        width: 18; height: 18; radius: 9
        color: Theme.colors.m3surfaceContainerHighest
        MaterialIcon {
            renderType: Text.QtRendering
            anchors.centerIn: parent
            icon: root.marked ? "check_circle" : "lock"
            fill: 1
            font.pixelSize: 13
            color: root.marked ? Theme.colors.m3primary : Theme.colors.m3onSurfaceVariant
        }
    }
    StyledText {
        renderType: Text.QtRendering
        visible: root.topLabel !== ""
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.bottom: parent.top
        anchors.bottomMargin: 6
        text: root.topLabel
        font.pixelSize: Theme.fpx(10)
        font.weight: Font.Bold
        color: Theme.colors.m3tertiary
    }
    ColumnLayout {
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.top: parent.bottom
        anchors.topMargin: 6
        spacing: 0
        StyledText {
            renderType: Text.QtRendering
            Layout.alignment: Qt.AlignHCenter
            Layout.maximumWidth: 104
            visible: text !== ""
            text: root.label
            size: "small"
            font.weight: root.selected || root.accent ? Font.Bold : Font.DemiBold
            elide: Text.ElideRight
            color: Theme.colors.m3onSurface
        }
        StyledText {
            renderType: Text.QtRendering
            Layout.alignment: Qt.AlignHCenter
            visible: root.sub !== ""
            text: root.sub
            font.pixelSize: Theme.fpx(10)
            color: Theme.colors.m3onSurfaceVariant
        }
    }

    MouseArea {
        anchors.fill: parent
        cursorShape: Qt.PointingHandCursor
        onPressed: if (root.holdable) holdAnim.restart()
        onReleased: {
            const done = root.hold >= 1;
            holdAnim.stop(); root.hold = 0;
            if (!done && containsMouse) { Sounds.play("click"); root.activated(); }
        }
        onCanceled: { holdAnim.stop(); root.hold = 0; }
    }
    NumberAnimation {
        id: holdAnim
        readonly property int holdMs: 650
        target: root; property: "hold"; from: 0; to: 1; duration: holdAnim.holdMs
        onFinished: { Sounds.play("tick"); root.held(); }
    }
}
