import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/sysinfo.js" as Sys
import "../../lib/perfextra.js" as PE

ColumnLayout {
    id: root

    property var cpuInfo: ({})
    property var memExtra: ({})
    property var uptimeInfo: ({})
    property var disks: []
    property var gpuExtra: null
    property var netList: []

    Layout.fillWidth: true
    spacing: Theme.spacing.small

    StyledText {
        text: I18n.tr("Thông lượng ổ đĩa & chi tiết phần cứng")
        font.weight: Font.DemiBold
    }

    Repeater {
        model: root.disks
        StyledRect {
            required property var modelData
            Layout.fillWidth: true
            implicitHeight: 36
            radius: Theme.rounding.small
            color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
            RowLayout {
                anchors.fill: parent
                anchors.leftMargin: Theme.padding.normal
                anchors.rightMargin: Theme.padding.normal
                spacing: Theme.spacing.normal
                StyledText { text: modelData.name; font.family: Theme.monoFamily; Layout.preferredWidth: 96 }
                StyledText { text: I18n.tr("Đọc: ") + PE.formatRate(modelData.readBps); size: "small"; font.family: Theme.monoFamily; Layout.fillWidth: true }
                StyledText { text: I18n.tr("Ghi: ") + PE.formatRate(modelData.writeBps); size: "small"; font.family: Theme.monoFamily; Layout.fillWidth: true }
                StyledText { text: I18n.tr("Bận: ") + modelData.busyPct + "%"; size: "small"; font.family: Theme.monoFamily; color: modelData.busyPct >= 80 ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant }
            }
        }
    }

    StyledRect {
        Layout.fillWidth: true
        implicitHeight: hwCol.implicitHeight + Theme.padding.normal * 2
        radius: Theme.rounding.small
        color: Theme.tint(Theme.colors.m3surfaceContainerHigh)

        ColumnLayout {
            id: hwCol
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.top: parent.top
            anchors.margins: Theme.padding.normal
            spacing: 4

            StyledText {
                visible: !!root.cpuInfo.model
                Layout.fillWidth: true
                wrapMode: Text.Wrap
                size: "small"
                text: I18n.tr("CPU: ") + (root.cpuInfo.model || "")
                      + (root.cpuInfo.cores ? " · " + root.cpuInfo.cores + "C/" + root.cpuInfo.cpus + "T" : "")
                      + (root.cpuInfo.maxMhz ? " · " + Math.round(Number(root.cpuInfo.maxMhz)) + " MHz" : "")
                      + (root.cpuInfo.l3 ? " · L3 " + root.cpuInfo.l3 : "")
                      + (root.cpuInfo.virt ? " · " + root.cpuInfo.virt : "")
            }
            StyledText {
                visible: !!root.uptimeInfo.uptime
                Layout.fillWidth: true
                size: "small"
                color: Theme.colors.m3onSurfaceVariant
                text: I18n.tr("Thời gian chạy: ") + (root.uptimeInfo.uptime || "") + (root.uptimeInfo.load ? " · Load: " + root.uptimeInfo.load : "")
            }
            StyledText {
                visible: (root.memExtra.cached || 0) > 0 || (root.memExtra.available || 0) > 0
                Layout.fillWidth: true
                size: "small"
                color: Theme.colors.m3onSurfaceVariant
                text: I18n.tr("Bộ nhớ đệm: ") + Sys.formatBytes(root.memExtra.cached || 0)
                      + " · Buffers: " + Sys.formatBytes(root.memExtra.buffers || 0)
                      + " · " + I18n.tr("Khả dụng: ") + Sys.formatBytes(root.memExtra.available || 0)
            }
            StyledText {
                visible: root.gpuExtra !== null
                Layout.fillWidth: true
                wrapMode: Text.Wrap
                size: "small"
                color: Theme.colors.m3onSurfaceVariant
                text: root.gpuExtra ? ("GPU: " + root.gpuExtra.name
                      + (root.gpuExtra.driver ? " · Driver " + root.gpuExtra.driver : "")
                      + (root.gpuExtra.pcie ? " · " + root.gpuExtra.pcie : "")
                      + (root.gpuExtra.encPct !== null ? " · Enc " + root.gpuExtra.encPct + "%" : "")
                      + (root.gpuExtra.decPct !== null ? " · Dec " + root.gpuExtra.decPct + "%" : "")
                      + (root.gpuExtra.fanPct !== null ? " · Fan " + root.gpuExtra.fanPct + "%" : "")) : ""
            }
            Repeater {
                model: root.netList
                StyledText {
                    required property var modelData
                    Layout.fillWidth: true
                    elide: Text.ElideRight
                    size: "small"
                    color: Theme.colors.m3onSurfaceVariant
                    text: I18n.tr("Mạng: ") + modelData.name + " (" + modelData.state + ")"
                          + (modelData.speedMbps > 0 ? " · " + modelData.speedMbps + " Mb/s" : "")
                          + (modelData.addrs.length ? " · " + modelData.addrs.join(", ") : "")
                          + (modelData.mac ? " · " + modelData.mac : "")
                }
            }
        }
    }
}
