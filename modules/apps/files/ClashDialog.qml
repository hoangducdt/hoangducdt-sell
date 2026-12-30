import QtQuick
import qs.theme
import qs.services
import qs.components

Item {
    id: root

    property var clash: null
    property bool all: false
    signal answered(string how, bool all)
    signal done()

    visible: clash !== null
    anchors.fill: parent
    z: 50
    onClashChanged: if (clash) { all = false; forceActiveFocus(); } else done()
    Keys.onPressed: e => {
        e.accepted = true;
        if (e.isAutoRepeat) return;
        if (e.key === Qt.Key_Escape) answered("stop", false);
        else if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter) answered("skip", all);
    }

    Rectangle { anchors.fill: parent; color: Theme.colors.m3scrim; opacity: 0.32 }
    MouseArea { anchors.fill: parent }
    StyledRect {
        anchors.centerIn: parent
        width: Math.min(460, parent.width - Theme.spacing.large * 2)
        height: body.implicitHeight + Theme.padding.large * 2
        radius: Theme.rounding.large
        color: Theme.colors.m3surfaceContainerHigh
        Column {
            id: body
            anchors { left: parent.left; right: parent.right; top: parent.top; margins: Theme.padding.large }
            spacing: Theme.spacing.normal
            StyledText { text: I18n.tr("Trùng tên"); size: "larger"; font.weight: Font.Medium }
            StyledText {
                width: parent.width
                text: root.clash ? I18n.tr("Nơi đến đã có “%1”.").arg(root.clash.name) : ""
                wrapMode: Text.Wrap
                marquee: false
            }
            Row {
                spacing: Theme.spacing.small
                MaterialIcon {
                    anchors.verticalCenter: parent.verticalCenter
                    icon: root.all ? "check_box" : "check_box_outline_blank"
                    fill: root.all ? 1 : 0
                    color: root.all ? Theme.colors.m3primary : Theme.colors.m3onSurfaceVariant
                    MouseArea { anchors { fill: parent; margins: -4 } onClicked: root.all = !root.all }
                }
                StyledText { anchors.verticalCenter: parent.verticalCenter; text: I18n.tr("Làm vậy với mọi mục trùng còn lại"); MouseArea { anchors.fill: parent; onClicked: root.all = !root.all } }
            }
            Flow {
                width: parent.width
                spacing: Theme.spacing.small
                layoutDirection: Qt.RightToLeft
                Chip { text: root.clash && root.clash.folder ? I18n.tr("Gộp") : I18n.tr("Thay"); visible: !!root.clash && root.clash.replace; selected: true; onClicked: root.answered("replace", root.all) }
                Chip { text: I18n.tr("Giữ cả hai"); onClicked: root.answered("both", root.all) }
                Chip { text: I18n.tr("Bỏ qua"); onClicked: root.answered("skip", root.all) }
                Chip { text: I18n.tr("Dừng"); onClicked: root.answered("stop", false) }
            }
        }
    }
}
