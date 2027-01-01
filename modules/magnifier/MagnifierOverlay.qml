import QtQuick
import Qt5Compat.GraphicalEffects
import Quickshell
import Quickshell.Wayland
import Quickshell.Widgets
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/magnifier.js" as M

PanelWindow {
    id: win

    readonly property bool lens: Magnifier.mode === "lens"
    readonly property real sx: M.scaleOf(picture.sourceSize.width, width)
    readonly property real sy: M.scaleOf(picture.sourceSize.height, height)
    readonly property var tone: M.levels(Magnifier.invert, Magnifier.contrast)
    property bool known: false
    property real px: width / 2
    property real py: height / 2
    property real zoom: known ? Magnifier.zoom : 1
    Behavior on zoom { Anim { kind: "fastEffects" } }

    function point(x: real, y: real): void { px = x; py = y; known = true; }

    screen: Quickshell.screens.find(s => s.name === Magnifier.screenName) ?? null
    color: "transparent"
    WlrLayershell.namespace: "sell-magnifier"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive
    exclusionMode: ExclusionMode.Ignore
    anchors { top: true; bottom: true; left: true; right: true }

    Timer { running: picture.status === Image.Ready && !win.known; interval: 250; onTriggered: win.known = true }

    Item {
        anchors.fill: parent
        focus: true
        Keys.onPressed: e => {
            e.accepted = true;
            if (e.key === Qt.Key_Escape) Magnifier.close();
            else if (e.key === Qt.Key_Plus || e.key === Qt.Key_Equal) Magnifier.zoom = M.step(Magnifier.zoom, 1);
            else if (e.key === Qt.Key_Minus || e.key === Qt.Key_Underscore) Magnifier.zoom = M.step(Magnifier.zoom, -1);
            else if (e.key >= Qt.Key_1 && e.key <= Qt.Key_9) Magnifier.zoom = e.key - Qt.Key_0;
            else if (e.key === Qt.Key_Space) Magnifier.refresh();
            else if (e.key === Qt.Key_M) Magnifier.mode = win.lens ? "full" : "lens";
            else if (e.key === Qt.Key_I) Magnifier.invert = !Magnifier.invert;
            else if (e.key === Qt.Key_C) Magnifier.contrast = !Magnifier.contrast;
            else e.accepted = false;
        }
    }

    Item {
        id: stage
        anchors.fill: parent
        visible: !Magnifier.blank
        clip: true
        layer.enabled: win.tone !== null
        layer.effect: LevelAdjust {
            minimumInput: win.tone?.minIn ?? "#00000000"
            maximumInput: win.tone?.maxIn ?? "#ffffffff"
            minimumOutput: win.tone?.minOut ?? "#00000000"
            maximumOutput: win.tone?.maxOut ?? "#ffffffff"
        }

        Image {
            id: picture
            readonly property real by: win.lens ? 1 : win.zoom
            source: "file://" + Magnifier.image
            x: M.offset(win.px, win.width, by, win.sx)
            y: M.offset(win.py, win.height, by, win.sy)
            width: win.width * by
            height: win.height * by
            smooth: !M.sharp(by) && by > 1
            onStatusChanged: if (status === Image.Ready) Magnifier.shown(); else if (status === Image.Error) Magnifier.failed()
        }

        Item {
            id: glass
            readonly property int size: Math.min(Config.get("magnifier.lensSize", 360), win.width, win.height)
            readonly property var h: M.lens(win.px, size, win.zoom, win.sx)
            readonly property var v: M.lens(win.py, size, win.zoom, win.sy)
            visible: win.lens && win.known
            x: h.pos
            y: v.pos
            width: size
            height: size
            ClippingRectangle {
                anchors.fill: parent
                radius: width / 2
                color: "black"
                Image {
                    source: win.lens ? picture.source : ""
                    x: glass.h.offset
                    y: glass.v.offset
                    width: win.width * win.zoom
                    height: win.height * win.zoom
                    smooth: !M.sharp(win.zoom) && win.zoom > 1
                }
            }
        }
    }
    Rectangle {
        visible: glass.visible && !Magnifier.blank
        x: glass.x - 3; y: glass.y - 3
        width: glass.width + 6; height: width
        radius: width / 2
        color: "transparent"
        border.width: 4
        border.color: Theme.colors.m3primary
    }

    MouseArea {
        id: area
        anchors.fill: parent
        hoverEnabled: true
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        cursorShape: win.lens ? Qt.CrossCursor : Qt.ArrowCursor
        onEntered: win.point(mouseX, mouseY)
        onPositionChanged: m => win.point(m.x, m.y)
        onClicked: m => { if (m.button === Qt.RightButton) Magnifier.close(); }
        Item { anchors.fill: parent; WheelStepper { onStep: dir => Magnifier.zoom = M.step(Magnifier.zoom, dir) } }
    }

    StyledRect {
        id: hud
        property bool awake: true
        function wake(): void { awake = true; rest.restart(); }
        readonly property bool low: win.py > win.height * 0.7
        anchors.horizontalCenter: parent.horizontalCenter
        y: low ? 48 : win.height - height - 48
        width: hint.width + 32
        height: hint.implicitHeight + 16
        radius: Math.min(height / 2, Theme.rounding.large)
        color: Theme.colors.m3surfaceContainer
        border.width: 1
        border.color: Theme.colors.m3outlineVariant
        visible: !Magnifier.blank && opacity > 0
        opacity: awake ? 1 : 0
        Behavior on opacity { Anim { kind: "effects" } }
        Timer { id: rest; interval: 4000; running: true; onTriggered: hud.awake = false }
        Connections {
            target: Magnifier
            function onZoomChanged(): void { hud.wake(); }
            function onModeChanged(): void { hud.wake(); }
            function onInvertChanged(): void { hud.wake(); }
            function onContrastChanged(): void { hud.wake(); }
        }
        StyledText {
            id: hint
            anchors.centerIn: parent
            width: Math.min(implicitWidth, win.width - 96)
            wrapMode: Text.Wrap
            horizontalAlignment: Text.AlignHCenter
            text: Magnifier.zoom + "×  ·  " + I18n.tr("Cuộn, + / −, 1–9: mức phóng · M: kính tròn / toàn màn · I: đảo màu · C: tương phản · Dấu cách: chụp lại · Esc: đóng")
        }
    }
}
