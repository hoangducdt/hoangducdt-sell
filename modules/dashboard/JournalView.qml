import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/journal.js" as J

// 6.98: dashboard → Nhật ký (services/Journal.qml): the systemd journal's newest entries, a level and
// worse (chips coloured like the rows), system / user, a time range, a service (typed or one of the
// frequent ones) and a text search. A row opens to its whole message; copy it, or follow the same filter
// live in a terminal. Read only while the tab is shown.
ColumnLayout {
    id: root

    property bool active: true
    onActiveChanged: if (active) Journal.refresh()
    Component.onCompleted: if (active) Journal.refresh()
    spacing: Theme.spacing.normal

    function levelColor(p: int): color {
        const l = J.level(p);
        return l === "err" ? Theme.colors.m3error : l === "warn" ? Theme.colors.m3tertiary : Theme.colors.m3onSurfaceVariant;
    }
    function levelIcon(p: int): string {
        const l = J.level(p);
        return l === "err" ? "error" : l === "warn" ? "warning" : "info";
    }
    property int opened: -1

    // ── level ──
    Flow {
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        Repeater {
            model: J.LEVELS
            Chip {
                required property var modelData
                text: I18n.tr(modelData.label)
                icon: ["error", "warning", "flag", "info", "bug_report"][index]
                required property int index
                selected: Journal.prio === modelData.prio
                tooltip: I18n.tr("Mức này và mọi mức nặng hơn")
                onClicked: Config.set("journal.prio", modelData.prio)
            }
        }
        Item { width: Theme.spacing.large; height: 1 }
        Chip { text: I18n.tr("Hệ thống"); icon: "dns"; selected: Journal.scope !== "user"; onClicked: Config.set("journal.scope", "system") }
        Chip { text: I18n.tr("Người dùng"); icon: "person"; selected: Journal.scope === "user"; onClicked: Config.set("journal.scope", "user") }
    }

    // ── time range ──
    Flow {
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        Repeater {
            model: [
                { id: "boot", label: I18n.tr("Lần khởi động này"), icon: "power_settings_new" },
                { id: "1h", label: I18n.tr("1 giờ qua"), icon: "schedule" },
                { id: "today", label: I18n.tr("Hôm nay"), icon: "today" },
                { id: "prev", label: I18n.tr("Lần khởi động trước"), icon: "history" }
            ]
            Chip {
                required property var modelData
                text: modelData.label
                icon: modelData.icon
                selected: Journal.range === modelData.id
                onClicked: Journal.range = modelData.id
            }
        }
    }

    // ── service / text ──
    RowLayout {
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        InputPill {
            id: srcBox
            Layout.preferredWidth: 260
            implicitHeight: 38
            fontSize: Theme.fontSize.normal
            placeholder: I18n.tr("Dịch vụ, vd. sddm")
            text: Journal.source
            onAccepted: Journal.source = text.trim()
        }
        InputPill {
            id: textBox
            Layout.fillWidth: true
            implicitHeight: 38
            fontSize: Theme.fontSize.normal
            placeholder: I18n.tr("Tìm trong nội dung — Enter")
            onAccepted: { Journal.text = text.trim(); Journal.refresh(); }
        }
        IconButton { icon: "refresh"; tooltip: I18n.tr("Đọc lại"); disabled: Journal.loading; onClicked: { Journal.source = srcBox.text.trim(); Journal.text = textBox.text.trim(); Journal.refresh(); } }
        IconButton { icon: "terminal"; tooltip: I18n.tr("Theo dõi trực tiếp trong terminal"); onClicked: Journal.follow() }
    }
    Flow {
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        visible: Journal.sources.length > 0
        Repeater {
            model: Journal.sources
            Chip {
                required property var modelData
                text: modelData.source
                badge: modelData.count
                maxWidth: 240
                selected: Journal.source === modelData.source
                onClicked: {
                    Journal.source = Journal.source === modelData.source ? "" : modelData.source;
                    srcBox.text = Journal.source;
                }
            }
        }
    }

    // ── entries ──
    RowLayout {
        Layout.fillWidth: true
        StyledText {
            Layout.fillWidth: true
            size: "small"; color: Theme.colors.m3onSurfaceVariant
            text: Journal.loading ? I18n.tr("Đang đọc…") : I18n.tr("%1 dòng, mới nhất trước").arg(Journal.entries.length)
        }
    }
    StyledText {
        visible: Journal.loaded && !Journal.loading && Journal.entries.length === 0
        Layout.fillWidth: true
        Layout.topMargin: Theme.spacing.large
        horizontalAlignment: Text.AlignHCenter
        wrapMode: Text.Wrap
        color: Theme.colors.m3onSurfaceVariant
        text: Journal.error || I18n.tr("Không có dòng nào khớp")
    }
    ListView {
        id: list
        visible: Journal.entries.length > 0
        Layout.fillWidth: true
        Layout.preferredHeight: Math.min(460, contentHeight)
        clip: true
        spacing: 2
        boundsBehavior: Flickable.StopAtBounds
        model: Journal.entries
        onModelChanged: root.opened = -1
        ScrollBar.vertical: ScrollBar { policy: ScrollBar.AsNeeded }
        delegate: StyledRect {
            id: row
            required property var modelData
            required property int index
            readonly property bool open: root.opened === index
            width: list.width - 10
            implicitHeight: col.implicitHeight + Theme.padding.small * 2
            radius: Theme.rounding.small
            color: open ? Theme.tint(Theme.colors.m3surfaceContainerHighest) : Theme.tint(Theme.colors.m3surfaceContainerHigh)
            StateLayer { onActivated: root.opened = row.open ? -1 : row.index }
            ColumnLayout {
                id: col
                x: Theme.padding.normal
                y: Theme.padding.small
                width: parent.width - Theme.padding.normal - Theme.padding.small
                spacing: 2
                RowLayout {
                    Layout.fillWidth: true
                    spacing: Theme.spacing.small
                    MaterialIcon { icon: root.levelIcon(row.modelData.prio); color: root.levelColor(row.modelData.prio); font.pixelSize: Theme.fontSize.larger }
                    StyledText {
                        size: "small"; color: Theme.colors.m3onSurfaceVariant
                        font.family: Theme.monoFamily
                        text: Qt.formatDateTime(new Date(row.modelData.time), Journal.range === "boot" || Journal.range === "1h" ? "HH:mm:ss" : "dd/MM HH:mm:ss")
                    }
                    StyledText {
                        Layout.maximumWidth: 200
                        elide: Text.ElideRight
                        size: "small"; font.weight: Font.DemiBold
                        text: row.modelData.source
                    }
                    StyledText {
                        Layout.fillWidth: true
                        elide: Text.ElideRight
                        size: "small"
                        color: J.level(row.modelData.prio) === "err" ? Theme.colors.m3error : Theme.colors.m3onSurface
                        text: row.modelData.first
                    }
                    IconButton {
                        visible: row.open
                        icon: "content_copy"; padding: 2
                        tooltip: I18n.tr("Chép nội dung")
                        onClicked: Clipboard.copyText(row.modelData.message)
                    }
                }
                StyledText {
                    visible: row.open
                    Layout.fillWidth: true
                    wrapMode: Text.WrapAnywhere
                    size: "small"
                    font.family: Theme.monoFamily
                    textFormat: Text.PlainText
                    text: row.modelData.message
                }
            }
        }
    }
}
