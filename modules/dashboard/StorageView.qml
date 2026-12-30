import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/storage.js" as St
import "../../lib/diskwarn.js" as D
import "../../lib/drivehealth.js" as H

ColumnLayout {
    id: root

    property bool active: true
    function load(): void { Storage.refresh(); DriveHealth.refresh(); }
    onActiveChanged: if (active) load()
    Component.onCompleted: if (active) load()
    spacing: Theme.spacing.normal

    readonly property real warnPct: Config.get("disks.warnPct", 90)
    readonly property real critPct: Config.get("disks.critPct", 97)
    function levelColor(u: real): color {
        const l = D.level(u, warnPct, critPct);
        return l === "crit" ? Theme.colors.m3error : l === "warn" ? Theme.colors.m3tertiary : Theme.colors.m3primary;
    }
    property string asking: ""
    Timer { id: askReset; interval: 4000; onTriggered: root.asking = "" }

    RowLayout {
        Layout.fillWidth: true
        StyledText { Layout.fillWidth: true; text: I18n.tr("Ổ đĩa"); font.weight: Font.DemiBold }
        Chip {
            icon: "hard_drive"
            text: I18n.tr("Quản lý ổ đĩa")
            onClicked: Quickshell.execDetached([Quickshell.shellPath("scripts/app.sh"), "disks"])
        }
    }
    Repeater {
        model: Storage.mounts
        StyledRect {
            id: mrow
            required property var modelData
            Layout.fillWidth: true
            implicitHeight: 56
            radius: Theme.rounding.small
            color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
            RowLayout {
                anchors.fill: parent
                anchors.leftMargin: Theme.padding.normal
                anchors.rightMargin: Theme.padding.normal
                spacing: Theme.spacing.normal
                MaterialIcon { icon: mrow.modelData.path === "/" ? "hard_drive" : "storage"; color: root.levelColor(mrow.modelData.usage) }
                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 4
                    RowLayout {
                        Layout.fillWidth: true
                        StyledText { Layout.fillWidth: true; elide: Text.ElideRight; text: mrow.modelData.label ? mrow.modelData.label + "  ·  " + mrow.modelData.path : mrow.modelData.path }
                        StyledText {
                            size: "small"; color: Theme.colors.m3onSurfaceVariant
                            text: I18n.tr("%1 / %2 · còn %3").arg(St.human(mrow.modelData.used)).arg(St.human(mrow.modelData.total)).arg(St.human(mrow.modelData.avail))
                        }
                    }
                    StyledRect {
                        Layout.fillWidth: true
                        implicitHeight: 6
                        radius: 3
                        color: Theme.colors.m3surfaceContainerHighest
                        StyledRect {
                            width: parent.width * Math.min(1, mrow.modelData.usage)
                            height: parent.height
                            radius: 3
                            color: root.levelColor(mrow.modelData.usage)
                        }
                    }
                }
            }
        }
    }

    StyledText {
        visible: DriveHealth.drives.length > 0
        Layout.topMargin: Theme.spacing.normal
        text: I18n.tr("Sức khoẻ ổ đĩa"); font.weight: Font.DemiBold
    }
    Repeater {
        model: DriveHealth.drives
        StyledRect {
            id: hrow
            required property var modelData
            readonly property color tone: modelData.state === "fail" ? Theme.colors.m3error : modelData.state === "warn" ? Theme.colors.m3tertiary
                : modelData.state === "ok" ? Theme.colors.m3primary : Theme.colors.m3outline
            Layout.fillWidth: true
            implicitHeight: 56
            radius: Theme.rounding.small
            color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
            RowLayout {
                anchors.fill: parent
                anchors.leftMargin: Theme.padding.normal
                anchors.rightMargin: Theme.padding.normal
                spacing: Theme.spacing.normal
                MaterialIcon { icon: hrow.modelData.state === "ok" ? "check_circle" : hrow.modelData.state === "unknown" ? "help" : "warning"; color: hrow.tone }
                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 0
                    StyledText { Layout.fillWidth: true; elide: Text.ElideRight; text: hrow.modelData.name + (hrow.modelData.dev ? "  ·  " + hrow.modelData.dev : "") }
                    StyledText {
                        Layout.fillWidth: true; elide: Text.ElideRight; size: "small"
                        color: hrow.modelData.reasons.length ? hrow.tone : Theme.colors.m3onSurfaceVariant
                        text: [I18n.tr(H.STATES[hrow.modelData.state])].concat(hrow.modelData.reasons.map(r => I18n.tr(H.REASONS[r]))).join(" · ")
                    }
                }
                StyledText {
                    size: "small"; color: Theme.colors.m3onSurfaceVariant
                    text: [hrow.modelData.temp !== null ? hrow.modelData.temp + " °C" : "",
                           hrow.modelData.hours !== null ? I18n.tr("%1 giờ chạy").arg(hrow.modelData.hours) : "",
                           hrow.modelData.bad !== null ? I18n.tr("%1 sector hỏng").arg(hrow.modelData.bad) : ""].filter(x => x).join("  ·  ")
                }
            }
        }
    }

    RowLayout {
        Layout.fillWidth: true
        Layout.topMargin: Theme.spacing.normal
        StyledText { Layout.fillWidth: true; text: I18n.tr("Thư mục lớn trong thư mục nhà"); font.weight: Font.DemiBold }
        StyledText { visible: Storage.scanning; text: I18n.tr("Đang quét…"); size: "small"; color: Theme.colors.m3onSurfaceVariant }
        Chip { text: I18n.tr("Quét lại"); icon: "refresh"; enabled: !Storage.scanning; onClicked: Storage.scan() }
    }
    Repeater {
        model: Storage.folders
        StyledRect {
            id: frow
            required property var modelData
            Layout.fillWidth: true
            implicitHeight: 36
            radius: Theme.rounding.small
            color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
            StyledRect {
                width: parent.width * (Storage.folders.length ? frow.modelData.bytes / Math.max(1, Storage.folders[0].bytes) : 0)
                height: parent.height
                radius: parent.radius
                color: Qt.alpha(Theme.colors.m3primary, 0.12)
            }
            StateLayer { onActivated: Storage.openDir(frow.modelData.path) }
            RowLayout {
                anchors.fill: parent
                anchors.leftMargin: Theme.padding.normal
                anchors.rightMargin: Theme.padding.normal
                spacing: Theme.spacing.normal
                MaterialIcon { icon: "folder"; color: Theme.colors.m3onSurfaceVariant }
                StyledText { Layout.fillWidth: true; elide: Text.ElideMiddle; text: frow.modelData.name }
                StyledText { text: St.human(frow.modelData.bytes); size: "small"; color: Theme.colors.m3onSurfaceVariant }
            }
        }
    }

    StyledText {
        visible: Storage.files.length > 0
        Layout.topMargin: Theme.spacing.normal
        text: I18n.tr("Tệp lớn (trên 100 MB)"); font.weight: Font.DemiBold
    }
    Repeater {
        model: Storage.files
        StyledRect {
            id: brow
            required property var modelData
            Layout.fillWidth: true
            implicitHeight: 44
            radius: Theme.rounding.small
            color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
            RowLayout {
                anchors.fill: parent
                anchors.leftMargin: Theme.padding.normal
                anchors.rightMargin: Theme.padding.small
                spacing: Theme.spacing.normal
                MaterialIcon { icon: "draft"; color: Theme.colors.m3onSurfaceVariant }
                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 0
                    StyledText { Layout.fillWidth: true; elide: Text.ElideMiddle; text: brow.modelData.name }
                    StyledText { Layout.fillWidth: true; elide: Text.ElideMiddle; text: brow.modelData.dir.replace(Paths.home, "~"); size: "small"; color: Theme.colors.m3onSurfaceVariant }
                }
                StyledText { text: St.human(brow.modelData.bytes); size: "small"; color: Theme.colors.m3onSurfaceVariant }
                IconButton { icon: "folder_open"; padding: 4; tooltip: I18n.tr("Mở thư mục chứa"); onClicked: Storage.openDir(brow.modelData.dir) }
            }
        }
    }

    StyledText { Layout.topMargin: Theme.spacing.normal; text: I18n.tr("Dọn dẹp"); font.weight: Font.DemiBold }
    Repeater {
        model: [
            { kind: "pacman", icon: "deployed_code", title: I18n.tr("Bộ đệm gói pacman"), desc: I18n.tr("Xoá bản cũ, giữ bản mới nhất của mỗi gói (paccache, cần mật khẩu)"), clean: I18n.tr("Dọn") },
            { kind: "journal", icon: "receipt_long", title: I18n.tr("Nhật ký hệ thống (journal)"), desc: I18n.tr("Thu gọn còn 100 MB (cần mật khẩu)"), clean: I18n.tr("Thu gọn") },
            { kind: "thumbs", icon: "photo_library", title: I18n.tr("Ảnh thu nhỏ"), desc: I18n.tr("~/.cache/thumbnails — trình quản lý tệp tạo lại khi cần"), clean: I18n.tr("Xoá") },
            { kind: "trash", icon: "delete", title: I18n.tr("Thùng rác"), desc: I18n.tr("Xoá hẳn mọi thứ trong thùng rác"), clean: I18n.tr("Dọn") }
        ]
        StyledRect {
            id: crow
            required property var modelData
            readonly property real bytes: Storage.sizes[modelData.kind] ?? -1
            readonly property bool busy: Storage.cleaning === modelData.kind || (modelData.kind === "trash" && Trash.busy)
            Layout.fillWidth: true
            implicitHeight: 52
            radius: Theme.rounding.small
            color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
            RowLayout {
                anchors.fill: parent
                anchors.leftMargin: Theme.padding.normal
                anchors.rightMargin: Theme.padding.small
                spacing: Theme.spacing.normal
                MaterialIcon { icon: crow.modelData.icon; color: Theme.colors.m3onSurfaceVariant }
                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 0
                    StyledText { Layout.fillWidth: true; elide: Text.ElideRight; text: crow.modelData.title }
                    StyledText { Layout.fillWidth: true; elide: Text.ElideRight; text: crow.modelData.desc; size: "small"; color: Theme.colors.m3onSurfaceVariant }
                }
                StyledText {
                    size: "small"; color: Theme.colors.m3onSurfaceVariant
                    text: crow.modelData.kind === "trash" ? I18n.tr("%1 mục").arg(Trash.count) : crow.bytes >= 0 ? St.human(crow.bytes) : "—"
                }
                Chip {
                    text: crow.busy ? I18n.tr("Đang dọn…") : root.asking === crow.modelData.kind ? I18n.tr("Bấm lần nữa") : crow.modelData.clean
                    icon: root.asking === crow.modelData.kind ? "warning" : "cleaning_services"
                    enabled: !crow.busy && !Storage.cleaning && (crow.modelData.kind !== "trash" || Trash.count > 0)
                    onClicked: {
                        if (crow.modelData.kind === "trash" && root.asking !== "trash") { root.asking = "trash"; askReset.restart(); return; }
                        root.asking = "";
                        Storage.clean(crow.modelData.kind);
                    }
                }
            }
        }
    }
    StyledText {
        visible: Storage.error !== ""
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3error
        text: Storage.error
    }
}
