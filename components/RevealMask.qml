import QtQuick

// White shapes revealing the new image during a wallpaper transition (`reveal` 0→1).
// Used as a MultiEffect mask by WallpaperLayer and by the transition previews in Settings.
Item {
    id: root
    property real reveal: 0
    property string transition: "fade"     // fade | wipe | circle | swipe | blinds | diagonal | clock
    readonly property real diag: Math.hypot(width, height)
    readonly property real k: reveal
    Rectangle {   // fade preview: whole area at once (opacity handled by the user)
        visible: root.transition === "fade"
        anchors.fill: parent
    }
    Rectangle {   // wipe: split open from the middle
        visible: root.transition === "wipe"
        anchors.centerIn: parent
        width: parent.width * root.k; height: parent.height
    }
    Rectangle {   // swipe: from the left edge
        visible: root.transition === "swipe"
        width: parent.width * root.k; height: parent.height
    }
    Rectangle {   // circle: grows from the centre
        visible: root.transition === "circle"
        anchors.centerIn: parent
        width: root.diag * root.k; height: width; radius: width / 2
    }
    Row {         // blinds: vertical slats widen
        visible: root.transition === "blinds"
        anchors.fill: parent
        Repeater {
            model: 12
            Item {
                width: root.width / 12; height: root.height
                Rectangle { anchors.centerIn: parent; width: parent.width * root.k; height: parent.height }
            }
        }
    }
    Item {        // diagonal sweep: a rotated square (covers the screen at k=1) grows from one side
        visible: root.transition === "diagonal"
        anchors.centerIn: parent
        width: root.diag; height: root.diag
        rotation: 25
        Rectangle { width: parent.width * root.k; height: parent.height }
    }
    // clock: a hand sweeps clockwise from 12 o'clock. Two clipped halves, each holding a
    // half-plane that rotates about the centre (no Canvas: masks are invisible items, and a
    // Canvas inside one never repaints).
    Item {
        visible: root.transition === "clock"
        anchors.fill: parent
        Item {          // right half: first 180°
            x: root.width / 2; width: root.width / 2; height: root.height
            clip: true
            Rectangle {
                x: 0; y: root.height / 2 - root.diag
                width: root.diag; height: root.diag * 2
                transform: Rotation { origin.x: 0; origin.y: root.diag; angle: -180 + Math.min(1, root.k * 2) * 180 }
            }
        }
        Item {          // left half: second 180°
            width: root.width / 2; height: root.height
            clip: true
            Rectangle {
                x: root.width / 2 - root.diag; y: root.height / 2 - root.diag
                width: root.diag; height: root.diag * 2
                transform: Rotation { origin.x: root.diag; origin.y: root.diag; angle: -180 + Math.max(0, root.k * 2 - 1) * 180 }
            }
        }
    }
}
