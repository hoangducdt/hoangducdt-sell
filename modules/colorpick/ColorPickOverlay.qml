import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import Quickshell.Widgets
import qs.theme
import qs.services
import qs.components

// Frozen screenshot of the focused screen with a pixel magnifier and the colour under the
// pointer; click picks it, Esc / right click cancels.
PanelWindow {
    id: win

    readonly property bool open: Screenshot.frozen !== ""
    property string hex: "#000000"
    property real mx: width / 2
    property real my: height / 2

    function sample(x: real, y: real): void {
        if (!canvas.pixelsReady) return;
        const sx = Math.floor(x * shot.sourceSize.width / width), sy = Math.floor(y * shot.sourceSize.height / height);
        const d = canvas.getContext("2d").getImageData(sx, sy, 1, 1).data;
        hex = "#" + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, "0")).join("");
    }

    visible: open
    screen: Quickshell.screens.find(s => s.name === Screenshot.frozenScreen) ?? Quickshell.screens[0]
    color: "black"
    WlrLayershell.namespace: "sell-colorpick"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    anchors { top: true; bottom: true; left: true; right: true }

    Shortcut { sequence: "Escape"; enabled: win.open; onActivated: Screenshot.finishPick("") }

    Image {
        id: shot
        anchors.fill: parent
        source: win.open ? "file://" + Screenshot.frozen : ""
        onSourceChanged: canvas.pixelsReady = false
        cache: false
        smooth: false
        // full size: the picker samples the screenshot's real pixels
        onStatusChanged: if (status === Image.Ready) canvas.loadImage(source)
    }
    // Off-screen canvas holding the screenshot pixels for exact sampling.
    Canvas {
        id: canvas
        visible: false
        width: shot.sourceSize.width
        height: shot.sourceSize.height
        property bool pixelsReady: false
        onImageLoaded: requestPaint()
        onPaint: { const c = getContext("2d"); c.drawImage(shot.source, 0, 0); pixelsReady = true; win.sample(win.mx, win.my); }
    }

    MouseArea {
        anchors.fill: parent
        hoverEnabled: true
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        cursorShape: Qt.BlankCursor
        onPositionChanged: m => { win.mx = m.x; win.my = m.y; win.sample(m.x, m.y); }
        onClicked: m => {
            if (m.button === Qt.RightButton) { Screenshot.finishPick(""); return; }
            win.sample(m.x, m.y);
            Screenshot.finishPick(win.hex);
        }
    }

    // Magnifier centred on the pointer: 15×15 screen pixels, nearest-neighbour, circular, with a
    // pixel grid and the sampled pixel framed in the middle.
    Item {
        id: loupe
        readonly property int size: 168
        readonly property int px: 15
        readonly property real cell: size / px
        width: size; height: size
        x: win.mx - size / 2
        y: win.my - size / 2
        ClippingRectangle {
            anchors.fill: parent
            radius: width / 2
            color: "black"
            ShaderEffectSource {
                anchors.fill: parent
                sourceItem: shot
                smooth: false
                sourceRect: Qt.rect(Math.floor(win.mx) - Math.floor(loupe.px / 2), Math.floor(win.my) - Math.floor(loupe.px / 2), loupe.px, loupe.px)
            }
            // pixel grid
            Repeater {
                model: loupe.px - 1
                Rectangle { required property int index; x: (index + 1) * loupe.cell; width: 1; height: loupe.size; color: Qt.rgba(0, 0, 0, 0.18) }
            }
            Repeater {
                model: loupe.px - 1
                Rectangle { required property int index; y: (index + 1) * loupe.cell; height: 1; width: loupe.size; color: Qt.rgba(0, 0, 0, 0.18) }
            }
        }
        // sampled pixel
        Rectangle {
            x: Math.floor(loupe.px / 2) * loupe.cell - 1
            y: Math.floor(loupe.px / 2) * loupe.cell - 1
            width: loupe.cell + 2; height: width
            color: "transparent"
            border.width: 2
            border.color: "white"
            Rectangle { anchors.fill: parent; anchors.margins: -1; color: "transparent"; border.width: 1; border.color: "black" }
        }
        // ring in the picked colour
        Rectangle { anchors.fill: parent; radius: width / 2; color: "transparent"; border.width: 4; border.color: win.hex }
        Rectangle { anchors.fill: parent; anchors.margins: -1; radius: width / 2; color: "transparent"; border.width: 1; border.color: Qt.rgba(1, 1, 1, 0.7) }
    }
    StyledRect {
        x: loupe.x + loupe.width / 2 - width / 2
        y: loupe.y + loupe.height + 10
        implicitWidth: row.implicitWidth + 16
        implicitHeight: 30
        radius: 15
        color: Theme.colors.m3surfaceContainer
        RowLayout {
            id: row
            anchors.centerIn: parent
            spacing: 6
            Rectangle { implicitWidth: 18; implicitHeight: 18; radius: 9; color: win.hex; border.width: 1; border.color: Theme.colors.m3outline }
            StyledText { text: win.hex.toUpperCase(); font.family: Theme.monoFamily; font.weight: Font.Bold }
        }
    }
    StyledText {
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.bottom: parent.bottom
        anchors.bottomMargin: 40
        text: I18n.tr("Bấm để lấy màu · Esc / chuột phải để huỷ")
        color: "white"
        style: Text.Outline
        styleColor: "black"
    }
}
