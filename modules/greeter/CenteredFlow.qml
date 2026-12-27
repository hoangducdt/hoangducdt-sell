import QtQuick
import qs.theme

Item {
    id: root
    default property alias content: flow.data
    readonly property real natural: flow.children.reduce((sum, c) => c.visible && c.implicitWidth > 0 ? sum + c.implicitWidth + flow.spacing : sum, -flow.spacing)
    implicitHeight: flow.implicitHeight
    Flow {
        id: flow
        anchors.horizontalCenter: parent.horizontalCenter
        width: Math.min(root.width, Math.max(1, Math.ceil(root.natural)))
        spacing: Theme.spacing.small
    }
}
