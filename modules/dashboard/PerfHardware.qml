import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../../lib/sysinfo.js" as Sys
import "../../lib/perfextra.js" as PE
import "../../lib/proc.js" as Proc

ColumnLayout {
    id: root

    property var cpuInfo: ({})
    property var cpuLive: ({})
    property var memExtra: ({})
    property var memBreakdown: ({})
    property var ramModules: null
    property var uptimeInfo: ({})
    property var disks: []
    property var diskMeta: ({})
    property var diskHist: ({})
    property var gpuExtra: null
    property var gpuHist: ({ enc: [], dec: [] })
    property var netList: []
    property var netRatesMap: ({})
    property var netHist: ({})
    property var wifiMap: ({})
    property var fans: []
    property string ejectMsg: ""
    property bool ejectFailed: false
    readonly property string diskNames: disks.map(d => d.name).join(" ")
    onDiskNamesChanged: if (diskNames && Object.keys(diskMeta).length) refreshStatic()
    signal refreshStatic()

    Layout.fillWidth: true
    spacing: Theme.spacing.small

    function ejectDisk(name: string): void {
        const argv = PE.ejectDiskArgv(name);
        if (!argv || ejectProc.running) return;
        ejectMsg = "";
        ejectProc.diskName = name;
        ejectProc.command = Proc.run(argv);
        ejectProc.running = true;
    }

    Process {
        id: ejectProc
        property string diskName: ""
        stderr: StdioCollector { id: ejectErr }
        onExited: code => {
            root.ejectMsg = code === 0
                ? I18n.tr("Đã tháo an toàn ổ %1").arg(ejectProc.diskName)
                : [I18n.tr("Không tháo được ổ %1").arg(ejectProc.diskName), ejectErr.text.trim().split("\n").pop()].filter(Boolean).join(": ");
            root.ejectFailed = code !== 0;
            root.refreshStatic();
        }
    }

    StyledText {
        text: I18n.tr("Chi tiết phần cứng")
        font.weight: Font.DemiBold
    }

    StyledRect {
        Layout.fillWidth: true
        implicitHeight: cpuCol.implicitHeight + Theme.padding.normal * 2
        radius: Theme.rounding.small
        color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
        ColumnLayout {
            id: cpuCol
            anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
            anchors.margins: Theme.padding.normal
            spacing: 4
            StyledText {
                visible: !!root.cpuInfo.model
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"
                text: I18n.tr("CPU: ") + (root.cpuInfo.model || "")
                      + (root.cpuInfo.cores ? " · " + root.cpuInfo.cores + "C/" + root.cpuInfo.cpus + "T" : "")
                      + (root.cpuLive.curMhz > 0 ? " · " + (root.cpuLive.curMhz / 1000).toFixed(2) + " GHz" : "")
                      + (root.cpuInfo.maxMhz ? " / " + (Number(root.cpuInfo.maxMhz) / 1000).toFixed(2) + " GHz" : "")
                      + (root.cpuInfo.l3 ? " · L3 " + root.cpuInfo.l3 : "")
                      + (root.cpuInfo.virt ? " · " + root.cpuInfo.virt : "")
            }
            StyledText {
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
                text: (root.uptimeInfo.uptime ? I18n.tr("Thời gian chạy: ") + root.uptimeInfo.uptime : "")
                      + (root.uptimeInfo.load ? " · Load: " + root.uptimeInfo.load : "")
                      + (root.cpuLive.processes > 0 ? " · " + I18n.tr("Tiến trình: ") + root.cpuLive.processes : "")
                      + (root.cpuLive.threads > 0 ? " · " + I18n.tr("Luồng: ") + root.cpuLive.threads : "")
                      + (root.cpuLive.handles > 0 ? " · " + I18n.tr("Handle: ") + root.cpuLive.handles : "")
            }
        }
    }

    StyledRect {
        visible: (root.memBreakdown.total || 0) > 0
        Layout.fillWidth: true
        implicitHeight: ramCol.implicitHeight + Theme.padding.normal * 2
        radius: Theme.rounding.small
        color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
        ColumnLayout {
            id: ramCol
            anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
            anchors.margins: Theme.padding.normal
            spacing: 6
            RowLayout {
                Layout.fillWidth: true
                StyledText { text: I18n.tr("Phân bổ RAM"); size: "small"; font.weight: Font.DemiBold; Layout.fillWidth: true }
                StyledText {
                    visible: root.ramModules !== null
                    size: "small"; color: Theme.colors.m3onSurfaceVariant
                    text: root.ramModules
                        ? ((root.ramModules.type ? root.ramModules.type + " " : "")
                           + (root.ramModules.speed ? root.ramModules.speed + " · " : "")
                           + I18n.tr("%1/%2 khe").arg(root.ramModules.usedSlots).arg(root.ramModules.slots))
                        : ""
                }
            }
            Rectangle {
                Layout.fillWidth: true
                Layout.preferredHeight: 10
                radius: 5
                clip: true
                color: Theme.colors.m3surfaceContainerHighest
                Row {
                    anchors.fill: parent
                    Rectangle { height: parent.height; width: parent.width * (root.memBreakdown.usedPct || 0); color: Theme.colors.m3primary }
                    Rectangle { height: parent.height; width: parent.width * (root.memBreakdown.cachePct || 0); color: Theme.colors.m3tertiary }
                    Rectangle { height: parent.height; width: parent.width * (root.memBreakdown.zramPct || 0); color: Theme.colors.m3secondary }
                }
            }
            StyledText {
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
                text: I18n.tr("Đang dùng: ") + Sys.formatBytes(root.memBreakdown.used || 0)
                      + " · " + I18n.tr("Đệm: ") + Sys.formatBytes(root.memBreakdown.cache || 0)
                      + ((root.memBreakdown.zram || 0) > 0 ? " · " + I18n.tr("Nén (zram): ") + Sys.formatBytes(root.memBreakdown.zram) : "")
                      + " · " + I18n.tr("Trống: ") + Sys.formatBytes(root.memBreakdown.free || 0)
                      + " · " + I18n.tr("Khả dụng: ") + Sys.formatBytes(root.memBreakdown.available || 0)
            }
        }
    }

    StyledRect {
        visible: root.gpuExtra !== null
        Layout.fillWidth: true
        implicitHeight: gpuCol.implicitHeight + Theme.padding.normal * 2
        radius: Theme.rounding.small
        color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
        ColumnLayout {
            id: gpuCol
            anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
            anchors.margins: Theme.padding.normal
            spacing: 6
            StyledText {
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"
                text: root.gpuExtra ? ("GPU: " + root.gpuExtra.name
                      + (root.gpuExtra.driver ? " · Driver " + root.gpuExtra.driver : "")
                      + (root.gpuExtra.pcie ? " · " + root.gpuExtra.pcie : "")) : ""
            }
            StyledText {
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
                text: root.gpuExtra ? (
                      (root.gpuExtra.gfxMhz !== null ? I18n.tr("Xung GPU: ") + Math.round(root.gpuExtra.gfxMhz) + " MHz" : "")
                      + (root.gpuExtra.memMhz !== null ? " · VRAM " + Math.round(root.gpuExtra.memMhz) + " MHz" : "")
                      + (root.gpuExtra.powerW !== null ? " · " + I18n.tr("Công suất: ") + root.gpuExtra.powerW.toFixed(1) + " W"
                         + (root.gpuExtra.powerLimitW !== null ? " / " + Math.round(root.gpuExtra.powerLimitW) + " W" : "") : "")
                      + (root.gpuExtra.encPct !== null ? " · " + I18n.tr("Mã hóa: ") + root.gpuExtra.encPct + "%" : "")
                      + (root.gpuExtra.decPct !== null ? " · " + I18n.tr("Giải mã: ") + root.gpuExtra.decPct + "%" : "")
                      + (root.gpuExtra.fanPct !== null ? " · " + I18n.tr("Quạt: ") + root.gpuExtra.fanPct + "%" : "")) : ""
            }
            PerfSparkline {
                Layout.fillWidth: true
                Layout.preferredHeight: 36
                seriesA: root.gpuHist.enc || []
                seriesB: root.gpuHist.dec || []
                colorA: Theme.colors.m3primary
                colorB: Theme.colors.m3tertiary
                maxVal: 100
            }
        }
    }

    StyledText {
        visible: root.disks.length > 0
        text: I18n.tr("Ổ đĩa")
        font.weight: Font.DemiBold
    }

    StyledText {
        visible: root.ejectMsg !== ""
        size: "small"
        color: root.ejectFailed ? Theme.colors.m3error : Theme.colors.m3primary
        Layout.fillWidth: true; wrapMode: Text.Wrap
        text: root.ejectMsg
    }

    Repeater {
        model: ScriptModel { values: root.disks.map(d => d.name) }
        StyledRect {
            id: diskCard
            required property string modelData
            readonly property var live: root.disks.find(d => d.name === modelData) || ({ name: modelData, readBps: 0, writeBps: 0, busyPct: 0 })
            readonly property var meta: root.diskMeta[modelData] || ({})
            readonly property var hist: root.diskHist[modelData] || ({ read: [], write: [], busy: [] })
            Layout.fillWidth: true
            implicitHeight: diskCol.implicitHeight + Theme.padding.normal * 2
            radius: Theme.rounding.small
            color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
            ColumnLayout {
                id: diskCol
                anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
                anchors.margins: Theme.padding.normal
                spacing: 4
                RowLayout {
                    Layout.fillWidth: true
                    spacing: 6
                    StyledText {
                        Layout.fillWidth: true; elide: Text.ElideRight; font.weight: Font.Medium
                        text: diskCard.modelData
                              + (diskCard.meta.model ? " — " + diskCard.meta.model : "")
                              + (diskCard.meta.kind ? " (" + diskCard.meta.kind + ")" : "")
                              + (diskCard.meta.isSystem ? " · " + I18n.tr("Ổ hệ thống") : "")
                    }
                    StyledText {
                        visible: !!diskCard.meta.smart
                        size: "small"
                        color: diskCard.meta.smart === "warn" ? Theme.colors.m3error : Theme.colors.m3primary
                        text: diskCard.meta.smart === "warn" ? I18n.tr("SMART: Cảnh báo") : I18n.tr("SMART: Tốt")
                    }
                    ConfirmChip {
                        visible: !!diskCard.meta.removable && !diskCard.meta.isSystem
                        idleIcon: "eject"
                        label: I18n.tr("Tháo ổ")
                        confirmLabel: I18n.tr("Bấm lần nữa để tháo")
                        onConfirmed: root.ejectDisk(diskCard.modelData)
                    }
                }
                StyledText {
                    Layout.fillWidth: true; size: "small"; color: Theme.colors.m3onSurfaceVariant
                    text: (diskCard.meta.size > 0 ? I18n.tr("Dung lượng: ") + Sys.formatBytes(diskCard.meta.size) : "")
                          + (diskCard.meta.formatted > 0 ? " · " + I18n.tr("Đã định dạng: ") + Sys.formatBytes(diskCard.meta.formatted) : "")
                          + " · " + I18n.tr("Đọc: ") + PE.formatRate(diskCard.live.readBps)
                          + " · " + I18n.tr("Ghi: ") + PE.formatRate(diskCard.live.writeBps)
                          + " · " + I18n.tr("Bận: ") + diskCard.live.busyPct + "%"
                }
                RowLayout {
                    Layout.fillWidth: true
                    spacing: Theme.spacing.small
                    PerfSparkline {
                        Layout.fillWidth: true; Layout.preferredHeight: 32
                        seriesA: diskCard.hist.read || []
                        seriesB: diskCard.hist.write || []
                        colorA: Theme.colors.m3primary
                        colorB: Theme.colors.m3tertiary
                        maxVal: 0
                    }
                    PerfSparkline {
                        Layout.preferredWidth: 120; Layout.preferredHeight: 32
                        seriesA: diskCard.hist.busy || []
                        colorA: diskCard.live.busyPct >= 80 ? Theme.colors.m3error : Theme.colors.m3secondary
                        maxVal: 100
                    }
                }
            }
        }
    }

    StyledText {
        visible: root.netList.length > 0
        text: I18n.tr("Mạng")
        font.weight: Font.DemiBold
    }

    Repeater {
        model: ScriptModel { values: root.netList.map(n => n.name) }
        StyledRect {
            id: netCard
            required property string modelData
            readonly property var live: root.netList.find(n => n.name === modelData) || ({ name: modelData, addrs: [], speedMbps: 0, mac: "" })
            readonly property var rates: root.netRatesMap[modelData] || ({ rxBps: 0, txBps: 0, rxTotal: 0, txTotal: 0 })
            readonly property var hist: root.netHist[modelData] || ({ rx: [], tx: [] })
            readonly property var wifi: root.wifiMap[modelData] || null
            Layout.fillWidth: true
            implicitHeight: netCol.implicitHeight + Theme.padding.normal * 2
            radius: Theme.rounding.small
            color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
            ColumnLayout {
                id: netCol
                anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
                anchors.margins: Theme.padding.normal
                spacing: 4
                StyledText {
                    Layout.fillWidth: true; elide: Text.ElideRight; font.weight: Font.Medium
                    text: netCard.modelData
                          + (netCard.wifi && netCard.wifi.ssid ? " · WiFi " + netCard.wifi.ssid : "")
                          + (netCard.wifi && netCard.wifi.signal !== null ? " (" + netCard.wifi.signal + "%)" : "")
                          + (netCard.live.speedMbps > 0 ? " · " + netCard.live.speedMbps + " Mb/s" : "")
                          + (netCard.live.addrs.length ? " · " + netCard.live.addrs.join(", ") : "")
                }
                StyledText {
                    Layout.fillWidth: true; size: "small"; color: Theme.colors.m3onSurfaceVariant
                    text: I18n.tr("Nhận: ") + PE.formatRate(netCard.rates.rxBps)
                          + " (" + I18n.tr("Tổng: ") + Sys.formatBytes(netCard.rates.rxTotal || 0) + ")"
                          + " · " + I18n.tr("Gửi: ") + PE.formatRate(netCard.rates.txBps)
                          + " (" + I18n.tr("Tổng: ") + Sys.formatBytes(netCard.rates.txTotal || 0) + ")"
                          + (netCard.live.mac ? " · " + netCard.live.mac : "")
                }
                PerfSparkline {
                    Layout.fillWidth: true; Layout.preferredHeight: 32
                    seriesA: netCard.hist.rx || []
                    seriesB: netCard.hist.tx || []
                    colorA: Theme.colors.m3primary
                    colorB: Theme.colors.m3tertiary
                    maxVal: 0
                }
            }
        }
    }

    StyledText {
        visible: root.fans.length > 0
        text: I18n.tr("Quạt tản nhiệt")
        font.weight: Font.DemiBold
    }

    StyledRect {
        visible: root.fans.length > 0
        Layout.fillWidth: true
        implicitHeight: fanFlow.implicitHeight + Theme.padding.normal * 2
        radius: Theme.rounding.small
        color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
        Flow {
            id: fanFlow
            anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
            anchors.margins: Theme.padding.normal
            spacing: Theme.spacing.normal
            Repeater {
                model: root.fans
                StyledText {
                    required property var modelData
                    size: "small"; font.family: Theme.monoFamily
                    text: modelData.label + ": " + modelData.rpm + " RPM"
                }
            }
        }
    }
}
