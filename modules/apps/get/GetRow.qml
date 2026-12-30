import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../../lib/downloads.js" as D
import "../../../lib/sysinfo.js" as Sys

StyledRect {
    id: root

    property var job: ({})
    property bool chosen: false
    signal asked(string what)
    signal picked()
    readonly property real part: D.part(job)
    readonly property bool live: job.state === "running"
    readonly property bool done: job.state === "done"
    readonly property bool bad: job.state === "failed"

    implicitHeight: body.implicitHeight + Theme.padding.normal * 2
    radius: Theme.rounding.normal
    color: chosen ? Theme.colors.m3secondaryContainer : Theme.colors.m3surfaceContainerHigh

    function status(): string {
        const j = root.job, size = j.size >= 0 ? Sys.formatBytes(j.size) : "", amount = Sys.formatBytes(j.got) + (size ? " / " + size : "");
        if (j.state === "done") return size + (j.missed?.length ? "  ·  " + I18n.tr("Trang không cho tải phụ đề: %1").arg(j.missed.join(", ")) : "");
        if (j.state === "queued") return I18n.tr("Đang chờ tới lượt") + (j.got > 0 ? "  ·  " + amount : "");
        if (j.state === "paused") return I18n.tr("Đã tạm dừng") + "  ·  " + amount;
        if (j.state === "waiting") return I18n.tr("Mất kết nối, tự thử lại sau ít phút") + "  ·  " + amount;
        if (j.state === "failed") return I18n.tr(D.troubleText(j.trouble));
        const left = D.clock(D.secondsLeft(j));
        return amount + "  ·  " + Sys.formatBytes(j.rate) + "/s" + (left ? "  ·  " + I18n.tr("còn") + " " + left : "");
    }

    MouseArea { anchors.fill: parent; onClicked: root.picked(); onDoubleClicked: if (root.done) root.asked("open") }
    ColumnLayout {
        id: body
        anchors { left: parent.left; right: parent.right; verticalCenter: parent.verticalCenter; leftMargin: Theme.padding.large; rightMargin: Theme.padding.normal }
        spacing: 4
        RowLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.normal
            MaterialIcon {
                icon: root.done ? "download_done" : root.bad ? "error" : root.job.state === "paused" ? "pause_circle" : root.live ? "downloading" : "schedule"
                color: root.bad ? Theme.colors.m3error : root.done ? Theme.colors.m3primary : Theme.colors.m3onSurfaceVariant
            }
            ColumnLayout {
                Layout.fillWidth: true
                spacing: 0
                StyledText { Layout.fillWidth: true; text: root.job.name ?? ""; elide: Text.ElideMiddle; font.weight: Font.Medium }
                StyledText { Layout.fillWidth: true; text: root.status(); size: "small"; elide: Text.ElideRight; color: root.bad ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant }
            }
            Repeater {
                model: D.actions(root.job)
                IconButton {
                    required property string modelData
                    icon: ({ pause: "pause", resume: "play_arrow", restart: "restart_alt", relink: "link", remove: "close", open: "open_in_new", folder: "folder_open" })[modelData]
                    tooltip: ({ pause: I18n.tr("Tạm dừng"), resume: I18n.tr("Tải tiếp"), restart: I18n.tr("Tải lại từ đầu"), relink: I18n.tr("Thay liên kết"), open: I18n.tr("Mở tệp"), folder: I18n.tr("Mở thư mục chứa"),
                                 remove: root.done ? I18n.tr("Bỏ khỏi danh sách, giữ tệp") : I18n.tr("Bỏ và xoá phần đã tải") })[modelData]
                    onClicked: root.asked(modelData)
                }
            }
        }
        Rectangle {
            visible: !root.done
            Layout.fillWidth: true
            implicitHeight: 4
            radius: 2
            color: Theme.colors.m3surfaceContainerHighest
            Rectangle {
                width: root.job.size > 0 ? parent.width * root.part : root.live ? parent.width : 0
                height: parent.height
                radius: 2
                opacity: root.job.size > 0 ? 1 : 0.35
                color: root.bad ? Theme.colors.m3error : root.live ? Theme.colors.m3primary : Theme.colors.m3outline
            }
        }
    }
}
