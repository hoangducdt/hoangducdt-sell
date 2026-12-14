import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import qs.theme
import qs.services
import qs.components
import "../../lib/notifs.js" as N

ColumnLayout {
    id: histRoot
    spacing: Theme.spacing.small

    RowLayout {
        Layout.fillWidth: true
        StyledText { text: I18n.tr("Thông báo"); size: "larger"; font.weight: Font.DemiBold; Layout.fillWidth: true }
        IconButton { icon: Notifs.dnd ? "notifications_off" : "notifications_active"; tooltip: I18n.tr("Không làm phiền"); toggled: Notifs.dnd; padding: 4; onClicked: Notifs.toggleDnd() }
        IconButton { icon: "clear_all"; padding: 4; onClicked: Notifs.clear() }
    }
    StyledText {
        visible: Notifs.history.length === 0
        Layout.alignment: Qt.AlignHCenter
        Layout.topMargin: Theme.spacing.large
        Layout.bottomMargin: Theme.spacing.large
        text: I18n.tr("Không có thông báo")
        color: Theme.colors.m3onSurfaceVariant
    }

    // Grouped by app: newest group first; a group shows its latest
    // notification, the rest on expand.
    property var expanded: ({})
    Repeater {
        model: N.groupByApp(Notifs.history).slice(0, 12)
        ColumnLayout {
            id: grp
            required property var modelData
            readonly property bool open: !!histRoot.expanded[modelData.key]
            Layout.fillWidth: true
            spacing: 4
            RowLayout {
                Layout.fillWidth: true
                Layout.topMargin: 4
                StyledText { Layout.fillWidth: true; text: I18n.tr(grp.modelData.app); size: "small"; font.weight: Font.Bold; color: Theme.colors.m3primary }
                StyledText { visible: grp.modelData.items.length > 1; text: grp.modelData.items.length; size: "small"; color: Theme.colors.m3onSurfaceVariant }
                IconButton {
                    visible: grp.modelData.items.length > 1
                    icon: grp.open ? "expand_less" : "expand_more"; padding: 0
                    onClicked: { const e = Object.assign({}, histRoot.expanded); e[grp.modelData.key] = !grp.open; histRoot.expanded = e; }
                }
                // mute this app for an hour (a rule: Settings → Notifications → Per app lists it); again = unmute
                Item {
                    id: mute
                    readonly property int idx: Notifs.appMuteRule(grp.modelData.app, Notifs.rules)
                    readonly property int minsLeft: idx >= 0 ? Notifs.minutesLeft(Notifs.activeRules(Notifs.rules)[idx]) : 0
                    visible: false
                }
                StyledText {
                    visible: mute.idx >= 0
                    text: mute.minsLeft > 0 ? I18n.tr("Đã tắt tiếng · còn %1 phút").replace("%1", mute.minsLeft) : I18n.tr("Đã tắt tiếng")
                    size: "small"; color: Theme.colors.m3onSurfaceVariant
                }
                IconButton {
                    icon: mute.idx >= 0 ? "notifications_paused" : "notifications_off"; tooltip: I18n.tr("Tắt tiếng ứng dụng này 1 giờ"); toggled: mute.idx >= 0; padding: 0
                    onClicked: Notifs.toggleMuteFor(grp.modelData.app, 60)
                }
                IconButton { icon: "close"; padding: 0; onClicked: { for (const it of grp.modelData.items) Notifs.removeHistory(it.id); } }
            }
            Repeater {
                model: grp.open ? grp.modelData.items.slice(0, 15) : grp.modelData.items.slice(0, 1)
                StyledRect {
                    id: item
                    required property var modelData
                    Layout.fillWidth: true
                    implicitHeight: col.implicitHeight + Theme.padding.normal * 2
                    radius: Theme.rounding.normal
                    color: Theme.tint(Theme.colors.m3surfaceContainerHigh)

                    RowLayout {
                        anchors.fill: parent
                        anchors.margins: Theme.padding.normal
                        spacing: Theme.spacing.normal

                        NotifIcon {
                            Layout.alignment: Qt.AlignTop
                            size: 28
                            // Notification image data (image://qsimage…) dies with the notification; files and icons persist.
                            source: Notifs.iconOf(item.modelData.image?.startsWith("image://") && !item.modelData.image.startsWith("image://icon/") ? "" : item.modelData.image ?? "",
                                                  item.modelData.appIcon ?? "", item.modelData.desktopEntry ?? "")
                        }
                        ColumnLayout {
                            id: col
                            Layout.fillWidth: true
                            spacing: 2
                            RowLayout {
                                Layout.fillWidth: true
                                StyledText { Layout.fillWidth: true; text: item.modelData.summary || item.modelData.appName; font.weight: Font.DemiBold }
                                StyledText { text: Theme.fmtTime(new Date(item.modelData.time), false); size: "small"; color: Theme.colors.m3onSurfaceVariant }
                            }
                            StyledText {
                                Layout.fillWidth: true
                                visible: text !== ""
                                text: item.modelData.body.replace(/<[^>]*>/g, "")
                                wrapMode: Text.Wrap
                                maximumLineCount: 3
                                size: "small"
                                color: Theme.colors.m3onSurfaceVariant
                            }
                        }
                        IconButton {
                            // a one-time code in the text (5.77)
                            readonly property string otp: N.otpCode(item.modelData.summary, item.modelData.body)
                            visible: otp !== ""
                            Layout.alignment: Qt.AlignTop; icon: "content_copy"; padding: 0
                            tooltip: I18n.tr("Chép mã ") + otp
                            onClicked: Clipboard.copySecret(otp)
                        }
                        IconButton { Layout.alignment: Qt.AlignTop; icon: "close"; padding: 0; onClicked: Notifs.removeHistory(item.modelData.id) }
                    }
                }

            }
        }
    }
}
