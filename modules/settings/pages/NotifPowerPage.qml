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
            // quiet hours (5.46)
            SettingRow {
                icon: "do_not_disturb_on"; title: I18n.tr("Giờ yên lặng"); description: I18n.tr("Tự Không làm phiền trong khung giờ này mỗi ngày (qua nửa đêm được, vd. 22:00 → 07:00)")
                StyledSwitch { checked: Notifs.quietCfg.enabled === true; onToggled: Config.set("notifications.quiet.enabled", checked) }
            }
            SettingRow {
                visible: Notifs.quietCfg.enabled === true
                icon: "schedule"; title: I18n.tr("Từ → đến")
                TextBox { boxWidth: 90; text: Notifs.quietCfg.from ?? "22:00"; onCommitted: t => { if (/^\d{1,2}:\d{2}$/.test(t)) Config.set("notifications.quiet.from", t); } }
                StyledText { text: "→" }
                TextBox { boxWidth: 90; text: Notifs.quietCfg.to ?? "07:00"; onCommitted: t => { if (/^\d{1,2}:\d{2}$/.test(t)) Config.set("notifications.quiet.to", t); } }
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

            // rules (notifications.rules): app and/or text → mute / drop / always show, for a while or always
            SectionTitle { text: "Luật thông báo" }
            StyledText {
                Layout.fillWidth: true
                text: I18n.tr("Khớp theo tên ứng dụng và/hoặc chữ trong tiêu đề, nội dung (không phân biệt hoa thường, dấu). Luật mới nằm trên cùng và được xét trước.")
                size: "small"
                color: Theme.colors.m3onSurfaceVariant
                wrapMode: Text.Wrap
            }
            StyledText {
                visible: Notifs.rules.length === 0
                Layout.fillWidth: true
                text: I18n.tr("Chưa có luật nào.")
                color: Theme.colors.m3onSurfaceVariant
            }
            Repeater {
                // (re-read when the rules change; the minutes left are as of that moment)
                model: Notifs.activeRules(Notifs.rules)
                SettingRow {
                    required property var modelData
                    readonly property int minsLeft: Notifs.minutesLeft(modelData)
                    icon: modelData.action === "drop" ? "delete_sweep" : modelData.action === "show" ? "notification_important" : "notifications_off"
                    title: (modelData.app || I18n.tr("Mọi ứng dụng")) + (modelData.match ? " · “" + modelData.match + "”" : "")
                    description: (modelData.action === "drop" ? I18n.tr("Bỏ hẳn, không lưu lịch sử") : modelData.action === "show" ? I18n.tr("Luôn hiện, kể cả khi Không làm phiền") : I18n.tr("Tắt popup và âm báo, vẫn lưu lịch sử"))
                                 + (minsLeft > 0 ? " · " + (minsLeft >= 120 ? I18n.tr("còn %1 giờ").replace("%1", Math.round(minsLeft / 60)) : I18n.tr("còn %1 phút").replace("%1", minsLeft)) : "")
                    IconButton { icon: "delete"; onClicked: Notifs.removeRule(modelData) }
                }
            }
            ColumnLayout {
                id: newRule
                property string action: "mute"
                property int minutes: 0
                Layout.fillWidth: true
                spacing: 6
                RowLayout {
                    Layout.fillWidth: true
                    spacing: 6
                    TextBox { id: ruleApp; boxWidth: 180; placeholder: I18n.tr("Ứng dụng (tuỳ chọn)") }
                    TextBox { id: ruleMatch; Layout.fillWidth: true; boxWidth: 180; placeholder: I18n.tr("Chữ trong thông báo (tuỳ chọn)") }
                }
                RowLayout {
                    Layout.fillWidth: true
                    spacing: 6
                    Segmented {
                        options: [{ value: "mute", label: I18n.tr("Tắt tiếng") }, { value: "drop", label: I18n.tr("Bỏ hẳn") }, { value: "show", label: I18n.tr("Luôn hiện") }]
                        value: newRule.action; onPicked: v => newRule.action = v
                    }
                    Segmented {
                        options: [{ value: 0, label: I18n.tr("Luôn") }, { value: 60, label: I18n.tr("1 giờ") }, { value: 480, label: I18n.tr("8 giờ") }, { value: 1440, label: I18n.tr("1 ngày") }]
                        value: newRule.minutes; onPicked: v => newRule.minutes = v
                    }
                    Item { Layout.fillWidth: true }
                    Chip {
                        text: I18n.tr("Thêm luật"); icon: "add"
                        onClicked: {
                            if (!Notifs.addRule({ app: ruleApp.text, match: ruleMatch.text, action: newRule.action, minutes: newRule.minutes })) return;
                            Sounds.play("tick"); ruleApp.text = ""; ruleMatch.text = "";
                        }
                    }
                }
                StyledText {
                    Layout.fillWidth: true
                    visible: !ruleApp.text.trim() && !ruleMatch.text.trim()
                    text: I18n.tr("Nhập ít nhất tên ứng dụng hoặc chữ cần khớp.")
                    size: "small"
                    color: Theme.colors.m3onSurfaceVariant
                }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Nguồn & nghỉ" }
            // auto game mode (5.55): niri's events only (lib/gamemode.js autoWanted / autoStep)
            SettingRow {
                icon: "sports_esports"; title: I18n.tr("Tự bật chế độ chơi game")
                description: I18n.tr("Không làm phiền, giữ màn hình sáng, hiệu năng — tự tắt khi hết điều kiện (sau 3 giây)")
                Segmented {
                    options: [{ value: "off", label: I18n.tr("Tắt") }, { value: "fullscreen", label: I18n.tr("Khi toàn màn hình") }, { value: "apps", label: I18n.tr("Khi mở app trong danh sách") }]
                    value: GameMode.autoCfg.mode; onPicked: v => Config.set("gameMode.auto", v)
                }
            }
            SettingRow {
                visible: GameMode.autoCfg.mode === "apps"
                icon: "list"; title: I18n.tr("Danh sách app")
                description: I18n.tr("App id của niri, cách nhau bằng dấu phẩy; * thay cho chuỗi bất kỳ (vd. steam_app_*)")
                TextBox { boxWidth: 260; text: GameMode.autoCfg.apps.join(", "); onCommitted: t => Config.set("gameMode.apps", t.split(",").map(x => x.trim()).filter(x => x)) }
            }
            // charge limit (5.48): UPower's thresholds (laptop with firmware support); read when shown
            SettingRow {
                visible: Battery.present && (Battery.charge?.supported ?? false)
                Component.onCompleted: Battery.readCharge()
                icon: "battery_charging_80"; title: I18n.tr("Giới hạn sạc pin")
                description: (Battery.charge?.end !== null && Battery.charge?.end !== undefined
                        ? I18n.tr("Dừng sạc ở %1%").arg(Battery.charge.end) + (Battery.charge.start !== null ? I18n.tr(", sạc lại dưới %1%").arg(Battery.charge.start) : "")
                        : I18n.tr("Ngưỡng do firmware chọn"))
                    + I18n.tr(" — giữ pin bền khi cắm sạc lâu")
                    + (Battery.chargeError ? "\n" + Battery.chargeError : "")
                StyledSwitch { checked: Battery.charge?.enabled ?? false; onToggled: Battery.setChargeLimit(checked) }
            }
            SettingRow {
                icon: "desktop_access_disabled"; title: I18n.tr("Tắt màn hình sau"); description: I18n.tr("0 = không tắt")
                ValueSlider { from: 0; to: 60; stepSize: 1; suffix: I18n.tr(" phút"); value: Config.get("idle.screenOffMinutes", 10); onMoved: v => Config.set("idle.screenOffMinutes", Math.round(v)) }
            }
            SettingRow {
                icon: "brightness_low"; title: I18n.tr("Làm tối trước khi tắt màn hình hoặc khoá"); description: I18n.tr("0 = không làm tối")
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
