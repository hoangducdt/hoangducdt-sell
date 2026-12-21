import QtQuick

Item {
    id: root
    property real reveal: 0
    property string transition: "fade"
    readonly property real diag: Math.hypot(width, height)
    readonly property real k: reveal
    Rectangle {
        visible: root.transition === "fade"
        anchors.fill: parent
    }
    Rectangle {
        visible: root.transition === "wipe"
        anchors.centerIn: parent
        width: parent.width * root.k; height: parent.height
    }
    Rectangle {
        visible: root.transition === "swipe"
        width: parent.width * root.k; height: parent.height
    }
    Rectangle {
        visible: root.transition === "circle"
        anchors.centerIn: parent
        width: root.diag * root.k; height: width; radius: width / 2
    }
    Row {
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
    Item {
        visible: root.transition === "diagonal"
        anchors.centerIn: parent
        width: root.diag; height: root.diag
        rotation: 25
        Rectangle { width: parent.width * root.k; height: parent.height }
    }
    Item {
        visible: root.transition === "clock"
        anchors.fill: parent
        Item {
            x: root.width / 2; width: root.width / 2; height: root.height
            clip: true
            Rectangle {
                x: 0; y: root.height / 2 - root.diag
                width: root.diag; height: root.diag * 2
                transform: Rotation { origin.x: 0; origin.y: root.diag; angle: -180 + Math.min(1, root.k * 2) * 180 }
            }
        }
        Item {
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
