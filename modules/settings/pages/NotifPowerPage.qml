import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."

ColumnLayout {
    spacing: Theme.spacing.small

    // the sections as tabs (one shown at a time)
    SettingTabs {
        tabs: [{ label: I18n.tr("Thông báo"), icon: "notifications" }, { label: "OSD", icon: "tune" }, { label: I18n.tr("Theo ứng dụng"), icon: "apps" }, { label: I18n.tr("Nguồn & nghỉ"), icon: "power_settings_new" }]
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Thông báo" }
            SettingRow {
                icon: "do_not_disturb_on"; title: I18n.tr("Không làm phiền"); description: I18n.tr("Vẫn lưu lịch sử, chỉ ẩn popup (trừ thông báo khẩn)")
                StyledSwitch { checked: Notifs.dnd; onToggled: Notifs.toggleDnd() }
            }
            SettingRow {
                icon: "screen_record"; title: I18n.tr("Tự Không làm phiền khi quay / chia sẻ màn hình"); description: I18n.tr("Thông báo không lọt vào video hay màn hình đang chia sẻ (vẫn lưu lịch sử)")
                StyledSwitch { checked: Config.get("notifications.dndWhileRecording", true); onToggled: Config.set("notifications.dndWhileRecording", checked) }
            }
            SettingRow {
                icon: "fullscreen"; title: I18n.tr("Tự Không làm phiền khi toàn màn hình"); description: I18n.tr("Xem phim, chơi game: chỉ thông báo khẩn mới hiện")
                StyledSwitch { checked: Config.get("notifications.dndFullscreen", false); onToggled: Config.set("notifications.dndFullscreen", checked) }
            }
            SettingRow {
                icon: "picture_in_picture"; title: I18n.tr("Vị trí popup"); description: I18n.tr("Bấm vào góc trên màn hình mẫu")
                // Mini screen: click a corner / the top or bottom centre
                StyledRect {
                    id: scr
                    readonly property string cur: Config.get("notifications.position", "top-right")
                    implicitWidth: 176; implicitHeight: 104
                    radius: Theme.rounding.normal
                    color: Theme.tint(Theme.colors.m3surfaceContainerHighest)
                    border.width: 1
                    border.color: Qt.alpha(Theme.colors.m3onSurface, 0.15)
                    Repeater {
                        model: [{ p: "top-left", x: 0, y: 0 }, { p: "top-center", x: 0.5, y: 0 }, { p: "top-right", x: 1, y: 0 },
                                { p: "bottom-left", x: 0, y: 1 }, { p: "bottom-right", x: 1, y: 1 }]
                        StyledRect {
                            id: spot
                            required property var modelData
                            readonly property bool sel: scr.cur === modelData.p
                            width: 46; height: 22; radius: 6
                            x: 8 + (scr.width - 16 - width) * modelData.x
                            y: 8 + (scr.height - 16 - height) * modelData.y
                            color: sel ? Theme.colors.m3primary : Qt.alpha(Theme.colors.m3onSurface, ma.containsMouse ? 0.25 : 0.12)
                            MouseArea { id: ma; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
                                onClicked: { Sounds.play("tick"); Config.set("notifications.position", spot.modelData.p); } }
                        }
                    }
                }
            }
            SettingRow {
                icon: "timer"; title: I18n.tr("Thời gian hiện — thường")
                ValueSlider { from: 2; to: 30; stepSize: 1; suffix: " s"; value: Config.get("notifications.timeout", 5000) / 1000; onMoved: v => Config.set("notifications.timeout", Math.round(v) * 1000) }
            }
            SettingRow {
                icon: "timer"; title: I18n.tr("Thời gian hiện — mức thấp")
                ValueSlider { from: 1; to: 30; stepSize: 1; suffix: " s"; value: Config.get("notifications.timeoutLow", 3000) / 1000; onMoved: v => Config.set("notifications.timeoutLow", Math.round(v) * 1000) }
            }
            SettingRow {
                icon: "priority_high"; title: I18n.tr("Thời gian hiện — khẩn"); description: I18n.tr("0 = giữ đến khi tự đóng")
                ValueSlider { from: 0; to: 60; stepSize: 1; suffix: " s"; value: Config.get("notifications.timeoutCritical", 0) / 1000; onMoved: v => Config.set("notifications.timeoutCritical", Math.round(v) * 1000) }
            }
            SettingRow {
                icon: "app_registration"; title: I18n.tr("Theo thời gian app yêu cầu"); description: I18n.tr("Nếu ứng dụng tự đặt thời gian hiện thì dùng thời gian đó")
                StyledSwitch { checked: Config.get("notifications.respectApp", true); onToggled: Config.set("notifications.respectApp", checked) }
            }
            SettingRow {
                icon: "stacks"; title: I18n.tr("Số popup tối đa")
                ValueSlider { from: 1; to: 10; stepSize: 1; value: Config.get("notifications.maxToasts", 5); onMoved: v => Config.set("notifications.maxToasts", Math.round(v)) }
            }
            SettingRow {
                icon: "notifications_active"; title: I18n.tr("Âm báo")
                StyledSwitch { checked: Config.get("notifications.sound", true); onToggled: Config.set("notifications.sound", checked) }
            }
            SettingRow {
                icon: "notifications_paused"; title: I18n.tr("Kêu cả với thông báo mức thấp")
                StyledSwitch { checked: Config.get("notifications.soundLow", false); onToggled: Config.set("notifications.soundLow", checked) }
            }
            StyledText {
                Layout.fillWidth: true
                text: I18n.tr("Trên popup: bấm = mở · chuột phải = đóng · chuột giữa = đóng tất cả · rê chuột = giữ lại")
                size: "small"
                color: Theme.colors.m3onSurfaceVariant
                wrapMode: Text.Wrap
            }
            SettingRow {
                icon: "history"; title: I18n.tr("Số thông báo lưu")
                ValueSlider { from: 10; to: 300; stepSize: 10; value: Config.get("notifications.history", 100); onMoved: v => Config.set("notifications.history", Math.round(v)) }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "OSD" }
            SettingRow {
                icon: "volume_down"; title: I18n.tr("Hiện OSD"); description: I18n.tr("Âm lượng, độ sáng và các mục bên dưới")
                StyledSwitch { checked: Config.get("osd.enabled", true); onToggled: Config.set("osd.enabled", checked) }
            }
            SettingRow {
                icon: "vertical_align_bottom"; title: I18n.tr("Vị trí")
                Segmented { options: [{ value: "top", label: I18n.tr("Trên") }, { value: "bottom", label: I18n.tr("Dưới") }]; value: Config.get("osd.position", "bottom"); onPicked: v => Config.set("osd.position", v) }
            }
            SettingRow {
                icon: "timer"; title: I18n.tr("Thời gian hiện")
                ValueSlider { from: 500; to: 5000; stepSize: 100; suffix: " ms"; value: Config.get("osd.timeout", 1500); onMoved: v => Config.set("osd.timeout", Math.round(v)) }
            }
            SettingRow {
                icon: "keyboard_capslock"; title: "Caps Lock / Num Lock"
                StyledSwitch { checked: Config.get("osd.locks", true); onToggled: Config.set("osd.locks", checked) }
            }
            SettingRow {
                icon: "language"; title: I18n.tr("Đổi kiểu bàn phím")
                StyledSwitch { checked: Config.get("osd.layout", true); onToggled: Config.set("osd.layout", checked) }
            }
            SettingRow {
                icon: "translate"; title: I18n.tr("Đổi bộ gõ (fcitx5)")
                StyledSwitch { checked: Config.get("osd.inputMethod", true); onToggled: Config.set("osd.inputMethod", checked) }
            }
            SettingRow {
                icon: "mic_off"; title: I18n.tr("Tắt / bật micro")
                StyledSwitch { checked: Config.get("osd.mic", true); onToggled: Config.set("osd.mic", checked) }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Thông báo theo ứng dụng" }
            StyledText {
                visible: Notifs.apps.length === 0
                Layout.fillWidth: true
                text: I18n.tr("Chưa có ứng dụng nào gửi thông báo. Ứng dụng sẽ hiện ở đây sau khi gửi thông báo, hoặc nhập tên bên dưới.")
                color: Theme.colors.m3onSurfaceVariant
                wrapMode: Text.Wrap
            }
            Repeater {
                model: Notifs.apps
                SettingRow {
                    required property string modelData
                    icon: Notifs.isMuted(modelData) ? "notifications_off" : "notifications"
                    title: modelData
                    description: Notifs.isMuted(modelData) ? I18n.tr("Tắt popup và âm báo, vẫn lưu lịch sử") : ""
                    StyledSwitch { checked: !Notifs.isMuted(modelData); onToggled: Notifs.toggleMuted(modelData) }
                }
            }

            SettingRow {
                icon: "add"; title: I18n.tr("Tắt thông báo của ứng dụng"); description: I18n.tr("Tên ứng dụng như trong thông báo (VD: discord, Spotify)")
                TextBox {
                    placeholder: I18n.tr("Tên ứng dụng")
                    onCommitted: t => { if (t.trim() && !Notifs.isMuted(t)) Notifs.toggleMuted(t); text = ""; }
                }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Nguồn & nghỉ" }
            SettingRow {
                icon: "desktop_access_disabled"; title: I18n.tr("Tắt màn hình sau"); description: I18n.tr("0 = không tắt")
                ValueSlider { from: 0; to: 60; stepSize: 1; suffix: I18n.tr(" phút"); value: Config.get("idle.screenOffMinutes", 10); onMoved: v => Config.set("idle.screenOffMinutes", Math.round(v)) }
            }
            SettingRow {
                icon: "brightness_low"; title: I18n.tr("Làm tối trước khi tắt màn hình"); description: I18n.tr("0 = không làm tối")
                ValueSlider { from: 0; to: 120; stepSize: 5; suffix: " s"; value: Config.get("idle.dimSeconds", 30); onMoved: v => Config.set("idle.dimSeconds", Math.round(v)) }
            }
            SettingRow {
                icon: "bedtime"; title: I18n.tr("Tự ngủ sau"); description: I18n.tr("0 = không tự ngủ")
                ValueSlider { from: 0; to: 180; stepSize: 5; suffix: I18n.tr(" phút"); value: Config.get("idle.suspendMinutes", 0); onMoved: v => Config.set("idle.suspendMinutes", Math.round(v)) }
            }
            SettingRow {
                icon: "lock_clock"; title: I18n.tr("Khoá màn hình khi rảnh"); description: I18n.tr("0 = không tự khoá")
                ValueSlider { from: 0; to: 60; stepSize: 1; suffix: I18n.tr(" phút"); value: Config.get("idle.lockMinutes", 0); onMoved: v => Config.set("idle.lockMinutes", Math.round(v)) }
            }
            SettingRow {
                icon: "lock"; title: I18n.tr("Khoá màn hình trước khi ngủ"); description: I18n.tr("Cả khi ngủ do gập máy, menu nguồn hay systemctl suspend")
                StyledSwitch { checked: Config.get("idle.lockBeforeSleep", true); onToggled: Config.set("idle.lockBeforeSleep", checked) }
            }
            SettingRow {
                icon: "play_circle"; title: I18n.tr("Không tắt màn hình khi phát media")
                StyledSwitch { checked: Config.get("idle.inhibitWhenMedia", true); onToggled: Config.set("idle.inhibitWhenMedia", checked) }
            }
            SettingRow {
                icon: "power"; title: I18n.tr("Tự động tắt màn hình / ngủ")
                StyledSwitch { checked: Config.get("idle.enabled", true); onToggled: Config.set("idle.enabled", checked) }
            }
            SettingRow {
                visible: PowerProfile.available
                icon: "bolt"; title: I18n.tr("Chế độ năng lượng")
                Segmented {
                    options: PowerProfile.order.map(p => ({ value: p, label: PowerProfile.label(p) }))
                    value: PowerProfile.current
                    onPicked: v => PowerProfile.set(v)
                }
            }
        }
    }
}
