import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../settings"
import "../../lib/docker.js" as D

StyledRect {
    id: row

    required property string modelData
    readonly property var c: Docker.byId[modelData] ?? null
    readonly property bool up: c?.state === "running"
    readonly property bool paused: c?.state === "paused"
    readonly property bool busy: Docker.busy !== ""
    readonly property bool opened: Docker.openId === modelData
    readonly property bool bad: c !== null && (c.health === "unhealthy" || c.state === "restarting" || c.state === "dead" || c.oom)
    readonly property var use: up ? Docker.stats[modelData] ?? null : null
    readonly property string note: c === null ? "" : c.oom ? I18n.tr("Bị dừng vì hết RAM") : c.health === "unhealthy" ? I18n.tr("Kiểm tra sức khoẻ báo lỗi")
        : c.health === "starting" ? I18n.tr("Đang kiểm tra sức khoẻ") : c.state === "restarting" ? I18n.tr("Đang tự khởi động lại liên tục") : ""

    visible: c !== null
    Layout.fillWidth: true
    implicitHeight: col.implicitHeight + Theme.padding.normal * 2
    radius: Theme.rounding.normal
    color: Theme.colors.m3surfaceContainerHigh

    ColumnLayout {
        id: col
        anchors { left: parent.left; right: parent.right; top: parent.top; margins: Theme.padding.normal }
        spacing: Theme.spacing.normal
        RowLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.normal
            Rectangle { Layout.preferredWidth: 10; Layout.preferredHeight: 10; radius: 5; color: row.bad ? Theme.colors.m3error : row.up ? Theme.colors.m3primary : Theme.colors.m3outline }
            ColumnLayout {
                Layout.fillWidth: true
                spacing: 0
                StyledText { text: (row.c?.name ?? "") + "  ·  " + (row.c?.image ?? ""); font.weight: Font.DemiBold; elide: Text.ElideRight; Layout.fillWidth: true }
                StyledText {
                    text: [row.note, row.c?.status, row.c?.project ? I18n.tr("bộ %1").arg(row.c.project) : "", row.c?.short].filter(Boolean).join("  ·  ")
                    size: "small"; color: row.bad ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant; elide: Text.ElideRight; Layout.fillWidth: true
                }
            }
            ColumnLayout {
                visible: row.use !== null
                spacing: 0
                StyledText { Layout.alignment: Qt.AlignRight; text: I18n.tr("CPU %1").arg((row.use?.cpu ?? 0).toFixed(1) + "%"); size: "small" }
                StyledText { Layout.alignment: Qt.AlignRight; text: I18n.tr("RAM %1").arg(row.use?.used ?? ""); size: "small"; color: Theme.colors.m3onSurfaceVariant }
            }
            Repeater {
                model: row.up ? row.c.web : []
                Chip {
                    required property var modelData
                    icon: "open_in_new"; text: String(modelData.port); tooltip: I18n.tr("Mở trang web của container")
                    onClicked: Qt.openUrlExternally(modelData.url)
                }
            }
            IconButton { visible: !row.up && !row.paused; disabled: row.busy; icon: "play_arrow"; tooltip: I18n.tr("Chạy"); onClicked: Docker.act("start", row.modelData) }
            IconButton { visible: row.paused; disabled: row.busy; icon: "resume"; tooltip: I18n.tr("Chạy tiếp"); onClicked: Docker.act("unpause", row.modelData) }
            IconButton { visible: row.up || row.paused; disabled: row.busy; icon: "stop"; tooltip: I18n.tr("Dừng"); onClicked: Docker.act("stop", row.modelData) }
            IconButton { visible: row.up; disabled: row.busy; icon: "restart_alt"; tooltip: I18n.tr("Khởi động lại"); onClicked: Docker.act("restart", row.modelData) }
            IconButton {
                icon: "receipt_long"; toggled: Docker.logsOf === row.modelData; tooltip: I18n.tr("Nhật ký")
                onClicked: toggled ? Docker.hideLogs() : Docker.showLogs(row.modelData)
            }
            IconButton { visible: row.up; icon: "terminal"; tooltip: I18n.tr("Mở terminal trong container"); onClicked: Docker.openShell(row.modelData) }
            IconButton {
                icon: row.opened ? "expand_less" : "tune"; tooltip: I18n.tr("Thiết lập container")
                onClicked: Docker.openId = row.opened ? "" : row.modelData
            }
        }

        Loader {
            Layout.fillWidth: true
            active: row.opened && row.c !== null
            visible: active
            sourceComponent: ColumnLayout {
                spacing: Theme.spacing.small
                SettingRow {
                    icon: "autorenew"; title: I18n.tr("Tự khởi động lại")
                    description: row.c.restarts > 0 ? I18n.tr("Đã tự khởi động lại %1 lần").arg(row.c.restarts) : I18n.tr("Khi container dừng hoặc máy khởi động")
                    Segmented {
                        value: row.c.restart
                        options: [{ value: "no", label: I18n.tr("Không") }, { value: "on-failure", label: I18n.tr("Khi lỗi") }, { value: "unless-stopped", label: I18n.tr("Trừ khi tự dừng") }, { value: "always", label: I18n.tr("Luôn luôn") }]
                        onPicked: v => Docker.setRestart(row.modelData, v)
                    }
                }
                SettingRow {
                    icon: "memory"; title: I18n.tr("Giới hạn RAM")
                    description: I18n.tr("Dùng quá mức này thì container bị dừng")
                    Segmented {
                        value: row.c.mem
                        options: D.memChoices(Docker.data.mem, row.c.mem).map(v => ({ value: v, label: v === 0 ? I18n.tr("Không giới hạn") : D.memText(v) }))
                        onPicked: v => Docker.setMem(row.modelData, v)
                    }
                }
                SettingRow {
                    icon: "speed"; title: I18n.tr("Giới hạn CPU")
                    description: I18n.tr("Tính theo số nhân")
                    Segmented {
                        value: row.c.cpus
                        options: D.cpuChoices(Docker.data.cpus, row.c.cpus).map(v => ({ value: v, label: v === 0 ? I18n.tr("Không giới hạn") : String(v) }))
                        onPicked: v => Docker.setCpus(row.modelData, v)
                    }
                }
                StyledText {
                    visible: row.c.project !== ""
                    Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
                    text: I18n.tr("Container thuộc bộ %1: tạo lại bộ thì các thiết lập trên về như trong tệp của bộ.").arg(row.c.project)
                }
                Repeater {
                    model: row.c.mounts
                    StyledText {
                        required property var modelData
                        Layout.fillWidth: true; size: "small"; elide: Text.ElideMiddle; color: Theme.colors.m3onSurfaceVariant
                        text: (modelData.volume ? "Volume  " : I18n.tr("Thư mục") + "  ") + modelData.from + "  →  " + modelData.to
                    }
                }
                RowLayout {
                    Layout.fillWidth: true
                    spacing: Theme.spacing.small
                    StyledText { Layout.fillWidth: true; size: "small"; color: Theme.colors.m3onSurfaceVariant; elide: Text.ElideRight; text: row.use ? I18n.tr("Mạng %1  ·  Ổ đĩa %2").arg(row.use.net).arg(row.use.disk) : "" }
                    Chip { visible: row.up; enabled: !row.busy; icon: "pause"; text: I18n.tr("Tạm dừng"); onClicked: Docker.act("pause", row.modelData) }
                    ConfirmChip {
                        enabled: !row.busy && !row.up && !row.paused
                        idleIcon: "delete"
                        label: row.up || row.paused ? I18n.tr("Dừng rồi mới xoá được") : I18n.tr("Xoá container")
                        confirmLabel: I18n.tr("Bấm lần nữa để xoá (volume giữ lại)")
                        onConfirmed: Docker.act("rm", row.modelData)
                    }
                }
            }
        }

        StyledRect {
            visible: Docker.logsOf === row.modelData
            onVisibleChanged: if (visible) log.follow = true
            Layout.fillWidth: true
            Layout.preferredHeight: 260
            radius: Theme.rounding.normal
            color: Theme.colors.m3surfaceContainerLowest
            clip: true
            ListView {
                id: log
                property bool follow: true
                anchors.fill: parent
                anchors.margins: Theme.padding.normal
                model: parent.visible ? Docker.logModel : null
                boundsBehavior: Flickable.StopAtBounds
                onMovementEnded: follow = atYEnd
                onCountChanged: if (follow) Qt.callLater(positionViewAtEnd)
                delegate: StyledText {
                    required property string line
                    width: log.width
                    text: line; textFormat: Text.PlainText
                    font.family: Theme.monoFamily; font.pixelSize: 12
                    wrapMode: Text.WrapAnywhere; elide: Text.ElideNone
                }
            }
            StyledText { anchors.centerIn: parent; visible: Docker.logModel.count === 0; text: I18n.tr("(trống)"); color: Theme.colors.m3outline }
        }
    }
}
