import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../../lib/deskinfo.js" as D

// 6.73.2: time since boot (/proc/uptime, read once a minute while the widget runs) and when
// the machine started. Laid out at 300×110 (a "fit" type: WidgetBody scales it).
Item {
    id: root
    required property Item body
    property real secs: -1
    readonly property date booted: new Date(Date.now() - Math.max(0, secs) * 1000)
    FileView { id: up; path: "/proc/uptime"; blockLoading: true; printErrors: false }
    function read(): void { up.reload(); secs = D.parseUptime(up.text()); }
    Component.onCompleted: read()
    Timer { interval: 60000; repeat: true; running: root.body.live; onTriggered: root.read() }

    RowLayout {
        anchors.fill: parent
        anchors.margins: root.body.op("card") === true ? Theme.padding.large : 0
        spacing: 14
        MaterialIcon { Layout.alignment: Qt.AlignVCenter; icon: "timelapse"; fill: 1; font.pixelSize: 48; color: root.body.pal.m3primary; style: Text.Raised; styleColor: Qt.alpha("#000000", 0.25) }
        ColumnLayout {
            Layout.fillWidth: true
            Layout.alignment: Qt.AlignVCenter
            spacing: 0
            StyledText {
                Layout.fillWidth: true
                text: root.secs >= 0 ? D.uptimeText(root.secs, s => I18n.tr(s)) : "–"
                elide: Text.ElideRight
                font.pixelSize: 28; font.weight: Font.Bold
                color: root.body.pal.m3onSurface; style: Text.Raised; styleColor: Qt.alpha("#000000", 0.3)
            }
            StyledText {
                visible: root.body.op("boot") !== false && root.secs >= 0
                Layout.fillWidth: true
                text: I18n.tr("Khởi động lúc") + " " + Theme.fmtTime(root.booted, false, true) + " · " + Theme.fmtDate(root.booted, "dd/MM")
                elide: Text.ElideRight
                font.pixelSize: 13
                color: root.body.pal.m3onSurfaceVariant; style: Text.Raised; styleColor: Qt.alpha("#000000", 0.3)
            }
        }
    }
}
