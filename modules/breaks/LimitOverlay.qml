import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import Quickshell.Widgets
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/usage.js" as U

// 6.70: the focused app has used up today's time (services/Usage.qml, usage.limits): its screen is covered
// until the user closes it, takes 5 more minutes or lets it go for today. Only the focused screen: focusing
// another window (niri's own keys still work) takes the cover away. Esc does nothing — it is the block.
Scope {
    Variants {
        model: Usage.blocked !== "" ? Quickshell.screens.filter(s => s.name === Niri.focusedOutput || (!Niri.focusedOutput && s === Quickshell.screens[0])) : []

        PanelWindow {
            id: win
            required property ShellScreen modelData
            screen: modelData
            readonly property string app: Usage.blocked
            readonly property var entry: Apps.lookup(app)
            readonly property var t: U.hm((Usage.limits[app] ?? 0) * 60)

            WlrLayershell.namespace: "sell-usage-limit"
            WlrLayershell.layer: WlrLayer.Overlay
            WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive
            exclusionMode: ExclusionMode.Ignore
            anchors { top: true; bottom: true; left: true; right: true }
            color: "transparent"

            Rectangle {
                anchors.fill: parent
                color: Qt.alpha(Theme.colors.m3scrim, 0.9)
                focus: true
                opacity: 0
                Component.onCompleted: opacity = 1
                Behavior on opacity { NumberAnimation { duration: Theme.duration("normal") } }

                ColumnLayout {
                    anchors.centerIn: parent
                    spacing: Theme.spacing.large
                    IconImage {
                        Layout.alignment: Qt.AlignHCenter
                        implicitSize: 72
                        source: Icons.path(win.entry?.icon ?? win.app, "application-x-executable")
                    }
                    StyledText {
                        Layout.alignment: Qt.AlignHCenter
                        text: I18n.tr("Hết giờ dùng %1 hôm nay").arg(win.entry?.name ?? win.app)
                        font.pixelSize: 30; font.weight: Font.DemiBold; color: "#ffffff"
                    }
                    StyledText {
                        Layout.alignment: Qt.AlignHCenter
                        text: I18n.tr("Giới hạn mỗi ngày: %1").arg(win.t.h > 0 ? I18n.tr("%1 giờ %2 phút").arg(win.t.h).arg(win.t.m) : I18n.tr("%1 phút").arg(win.t.m))
                        color: "#e0e0e0"
                    }
                    RowLayout {
                        Layout.alignment: Qt.AlignHCenter
                        spacing: Theme.spacing.small
                        Chip { text: I18n.tr("Đóng app"); icon: "close"; selected: true; onClicked: Usage.closeBlocked() }
                        Chip { text: I18n.tr("Thêm 5 phút"); icon: "more_time"; onClicked: Usage.grant(win.app, 5) }
                        Chip { text: I18n.tr("Bỏ giới hạn hôm nay"); icon: "timer_off"; onClicked: Usage.skipToday(win.app) }
                    }
                }
            }
        }
    }
}
