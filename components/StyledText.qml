import QtQuick
import qs.theme

Text {
    id: root
    readonly property int marqueeLingerStart: 600
    readonly property int marqueeLingerEnd: 900

    property string size: "normal"
    property bool animateColor: true
    property bool marquee: true
    property bool cut: false
    function syncCut(): void { if (!running) cut = truncated; }
    onTruncatedChanged: Qt.callLater(syncCut)
    readonly property bool running: mq.item?.running ?? false
    property real scroll: 0
    readonly property real travel: Math.max(0, contentWidth - width)

    textFormat: Text.PlainText
    color: Theme.colors.m3onSurface
    font.family: Theme.fontFamily
    font.pixelSize: Theme.fontSize[size] ?? Theme.fontSize.normal
    renderType: Text.NativeRendering
    Component.onCompleted: {
        for (let p = parent; p; p = p.parent)
            if (p.scaledText === true) { renderType = Text.QtRendering; break; }
    }
    verticalAlignment: Text.AlignVCenter
    elide: Text.ElideRight

    Behavior on color {
        enabled: animateColor
        CAnim {}
    }

    Loader {
        id: mq
        anchors.fill: parent
        active: root.marquee && root.cut && root.wrapMode === Text.NoWrap
        sourceComponent: Item {
            readonly property bool running: hover.hovered
            HoverHandler { id: hover }
            Binding { target: root; property: "elide"; value: Text.ElideNone; when: hover.hovered }
            Binding { target: root; property: "leftPadding"; value: -root.scroll; when: hover.hovered }
            Binding { target: root; property: "rightPadding"; value: root.scroll; when: hover.hovered }
            Binding { target: root; property: "clip"; value: true; when: hover.hovered }
            SequentialAnimation {
                running: hover.hovered
                loops: Animation.Infinite
                onStopped: root.scroll = 0
                PauseAnimation { duration: root.marqueeLingerStart }
                NumberAnimation { target: root; property: "scroll"; from: 0; to: root.travel; duration: Math.max(800, root.travel * 22); easing.type: Easing.InOutSine }
                PauseAnimation { duration: root.marqueeLingerEnd }
                NumberAnimation { target: root; property: "scroll"; to: 0; duration: Math.max(800, root.travel * 22); easing.type: Easing.InOutSine }
            }
        }
    }
}
