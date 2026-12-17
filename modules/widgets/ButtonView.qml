import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components
import "../../lib/widgets.js" as W

// 6.73.1: a button widget — an icon + a label; a click runs its command (sh -c, from home).
// No command yet: it says where to set one.
Item {
    id: root
    required property Item body
    readonly property var argv: W.buttonArgv(body.op("command"))
    readonly property real k: Math.min(width, height) / 120

    StateLayer {
        radius: Theme.rounding.large
        color: root.body.pal.m3primary
        disabled: !root.argv
        onActivated: {
            Sounds.play("tick");
            Quickshell.execDetached({ command: root.argv, workingDirectory: Paths.home });
        }
    }
    ColumnLayout {
        anchors.centerIn: parent
        width: parent.width - 12 * root.k
        spacing: 4 * root.k
        MaterialIcon {
            Layout.alignment: Qt.AlignHCenter
            icon: root.body.op("icon") || "smart_button"
            fill: 1
            font.pixelSize: 48 * root.k
            color: root.body.pal.m3primary
        }
        StyledText {
            Layout.fillWidth: true
            horizontalAlignment: Text.AlignHCenter
            text: root.argv ? (root.body.op("text") ?? "") : I18n.tr("Đặt lệnh trong chế độ chỉnh widget")
            elide: Text.ElideRight
            wrapMode: root.argv ? Text.NoWrap : Text.Wrap
            maximumLineCount: 2
            font.pixelSize: (root.argv ? 15 : 11) * root.k
            font.weight: Font.DemiBold
            color: root.argv ? root.body.pal.m3onSurface : root.body.pal.m3onSurfaceVariant
        }
    }
}
