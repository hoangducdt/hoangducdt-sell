import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../../lib/localsend.js" as LS

Item {
    id: root

    property var clash: null
    property bool all: false
    readonly property bool short: !!clash && clash.ev === "short"
    readonly property bool sides: !!clash && !short && !clash.folder && clash.replace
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
        else if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter) answered(short ? "stop" : "skip", all);
    }

    function when(at: real, other: real): string {
        const text = Qt.formatDateTime(new Date(at), "dd/MM/yyyy HH:mm");
        return at - other > 2000 ? text + "  ·  " + I18n.tr("mới hơn") : text;
    }

    Rectangle { anchors.fill: parent; color: Theme.colors.m3scrim; opacity: 0.32 }
    MouseArea { anchors.fill: parent }
    StyledRect {
        anchors.centerIn: parent
        width: Math.min(540, parent.width - Theme.spacing.large * 2)
        height: body.implicitHeight + Theme.padding.large * 2
        radius: Theme.rounding.large
        color: Theme.colors.m3surfaceContainerHigh
        Column {
            id: body
            anchors { left: parent.left; right: parent.right; top: parent.top; margins: Theme.padding.large }
            spacing: Theme.spacing.normal
            StyledText { text: root.short ? I18n.tr("Không đủ chỗ trống") : I18n.tr("Trùng tên"); size: "larger"; font.weight: Font.Medium }
            StyledText {
                width: parent.width
                text: !root.clash ? "" : root.short ? I18n.tr("Cần %1, nơi đến còn trống %2. Chép tiếp thì có thể hết chỗ giữa chừng.").arg(LS.sizeText(root.clash.need)).arg(LS.sizeText(root.clash.free)) : I18n.tr("Nơi đến đã có “%1”.").arg(root.clash.name)
                wrapMode: Text.Wrap
                marquee: false
            }
            Grid {
                visible: root.sides
                columns: 3
                columnSpacing: Theme.spacing.large
                rowSpacing: Theme.spacing.small
                Repeater {
                    model: root.sides ? [I18n.tr("Bản mới chép"), LS.sizeText(root.clash.newSize), root.when(root.clash.newTime, root.clash.oldTime), I18n.tr("Bản đang có"), LS.sizeText(root.clash.oldSize), root.when(root.clash.oldTime, root.clash.newTime)] : []
                    StyledText { required property string modelData; text: modelData; size: "small"; marquee: false; color: Theme.colors.m3onSurfaceVariant }
                }
            }
            Row {
                visible: !root.short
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
                Chip { text: root.clash && root.clash.folder ? I18n.tr("Gộp") : I18n.tr("Thay"); visible: !!root.clash && !root.short && root.clash.replace; selected: true; onClicked: root.answered("replace", root.all) }
                Chip { text: I18n.tr("Vẫn chép"); visible: root.short; onClicked: root.answered("go", false) }
                Chip { text: I18n.tr("Thay nếu mới hơn"); visible: !!root.clash && !root.short && root.clash.replace && (root.all || !root.clash.folder); onClicked: root.answered("newer", root.all) }
                Chip { text: I18n.tr("Giữ cả hai"); visible: !root.short; onClicked: root.answered("both", root.all) }
                Chip { text: I18n.tr("Bỏ qua"); visible: !root.short; onClicked: root.answered("skip", root.all) }
                Chip { text: I18n.tr("Dừng"); onClicked: root.answered("stop", false) }
            }
        }
    }
}
