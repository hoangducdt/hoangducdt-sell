import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

// 6.16: the apps keeping the machine awake (services/Inhibitors.qml). "End" (the user's own processes
// only) asks for a second press, like the power menu.
ColumnLayout {
    id: root
    spacing: 2
    property int armed: 0             // pid armed for ending (second press ends it)
    Timer { id: disarm; interval: 4000; onTriggered: root.armed = 0 }

    StyledText { text: I18n.tr("Đang chặn ngủ / tắt màn hình"); size: "small"; color: Theme.colors.m3onSurfaceVariant }
    Repeater {
        model: Inhibitors.list
        StyledRect {
            id: row
            required property var modelData
            Layout.fillWidth: true
            implicitHeight: 44
            radius: Theme.rounding.normal
            color: Theme.colors.m3surfaceContainerHigh
            RowLayout {
                anchors.fill: parent
                anchors.leftMargin: Theme.padding.normal
                anchors.rightMargin: Theme.padding.small
                spacing: Theme.spacing.small
                MaterialIcon { icon: row.modelData.what.indexOf("sleep") >= 0 ? "bedtime_off" : row.modelData.what.indexOf("shutdown") >= 0 ? "power_off" : "visibility"; font.pixelSize: 20; color: Theme.colors.m3tertiary }
                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 0
                    StyledText { Layout.fillWidth: true; text: row.modelData.who; elide: Text.ElideRight }
                    StyledText { Layout.fillWidth: true; visible: text !== ""; text: row.modelData.why; size: "small"; color: Theme.colors.m3onSurfaceVariant; elide: Text.ElideRight }
                }
                Chip {
                    visible: row.modelData.mine
                    text: root.armed === row.modelData.pid ? I18n.tr("Bấm lần nữa") : I18n.tr("Kết thúc")
                    icon: "close"
                    selected: root.armed === row.modelData.pid
                    onClicked: {
                        if (root.armed === row.modelData.pid) { root.armed = 0; Inhibitors.end(row.modelData); }
                        else { root.armed = row.modelData.pid; disarm.restart(); }
                    }
                }
            }
        }
    }
}
