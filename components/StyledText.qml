import QtQuick
import qs.theme

// Themed text. A single line cut short (elided) runs back and forth inside its own box while the
// pointer is over it, so the whole text can be read anywhere — also in the thin bar window, where
// a tooltip would be clipped. marquee: false turns that off. The machinery is only created for
// texts that are really cut short.
Text {
    id: root
    // hover marquee pauses, ms (named: tests/a11y.test.js bans literal animation durations)
    readonly property int marqueeLingerStart: 600
    readonly property int marqueeLingerEnd: 900

    property string size: "normal" // small | normal | larger | large | extraLarge
    property bool animateColor: true
    property bool marquee: true
    // cut short (remembered while running: un-eliding for the run clears `truncated`; deferred,
    // as starting a run changes `truncated` mid-evaluation)
    property bool cut: false
    // (the object's own function: Qt skips it when the text was destroyed meanwhile)
    function syncCut(): void { if (!running) cut = truncated; }
    onTruncatedChanged: Qt.callLater(syncCut)
    readonly property bool running: mq.item?.running ?? false
    property real scroll: 0
    readonly property real travel: Math.max(0, contentWidth - width)

    // plain by default: window titles, media titles, notification summaries, polkit messages come
    // from outside, and rich text would load a remote <img> on render (opt in where wanted)
    textFormat: Text.PlainText
    color: Theme.colors.m3onSurface
    font.family: Theme.fontFamily
    font.pixelSize: Theme.fontSize[size] ?? Theme.fontSize.normal
    renderType: Text.NativeRendering
    // inside content drawn at one size and scaled (a desktop widget's `scaledText: true` box):
    // native glyphs would be resampled into jagged edges, Qt's distance-field text scales cleanly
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
            // while running: the whole line, slid left by `scroll` and clipped to the box (restored after)
            Binding { target: root; property: "elide"; value: Text.ElideNone; when: hover.hovered }
            Binding { target: root; property: "leftPadding"; value: -root.scroll; when: hover.hovered }
            // (+ the same on the right: implicitWidth stays put, so a layout doesn't shrink the box mid-run)
            Binding { target: root; property: "rightPadding"; value: root.scroll; when: hover.hovered }
            Binding { target: root; property: "clip"; value: true; when: hover.hovered }
            SequentialAnimation {
                // marquee: it is how a truncated line is read at all, so it keeps running under reduce motion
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
