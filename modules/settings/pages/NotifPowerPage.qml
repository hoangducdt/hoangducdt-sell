import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."
import "../../../lib/lock.js" as LK
import "../../../lib/osd.js" as O

ColumnLayout {
    id: page
    spacing: Theme.spacing.small
    readonly property var breakSteps: [0, 20, 30, 45, 60, 90].map(m => ({ value: m, label: m ? m + I18n.tr(" phút") : I18n.tr("Tắt") }))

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
                icon: "visibility"; title: I18n.tr("Nhắc nghỉ mắt (20-20-20)"); description: I18n.tr("Tính theo thời gian ngồi máy; rời máy 5 phút là đã nghỉ")
                Segmented { options: page.breakSteps; value: Config.get("breaks.eyes", 0); onPicked: v => Config.set("breaks.eyes", v) }
            }
            SettingRow {
                icon: "directions_walk"; title: I18n.tr("Nhắc đứng dậy vận động"); description: I18n.tr("Tính theo thời gian ngồi máy; rời máy 5 phút là đã nghỉ")
                Segmented { options: page.breakSteps; value: Config.get("breaks.stand", 0); onPicked: v => Config.set("breaks.stand", v) }
            }
            SettingRow {
                icon: "water_drop"; title: I18n.tr("Nhắc uống nước"); description: I18n.tr("Tính theo thời gian ngồi máy; rời máy 5 phút là đã nghỉ")
                Segmented { options: page.breakSteps; value: Config.get("breaks.water", 0); onPicked: v => Config.set("breaks.water", v) }
            }
            SettingRow {
                enabled: Breaks.on; opacity: enabled ? 1 : 0.4
                icon: "timer"; title: I18n.tr("Phủ màn hình khi đến giờ nghỉ")
                description: I18n.tr("Làm tối mọi màn hình kèm đếm ngược; Esc hoặc Bỏ qua để đóng. Đang toàn màn hình (game, phim) thì chỉ thông báo")
                CfgSwitch { key: "breaks.overlay"; def: false }
                IconButton { icon: "play_arrow"; padding: 4; tooltip: I18n.tr("Thử ngay"); onClicked: Breaks.start(["eyes"]) }
            }
            Repeater {
                model: [{ k: "eyes", icon: "visibility", title: I18n.tr("Nghỉ mắt trong"), def: 20 }, { k: "stand", icon: "directions_walk", title: I18n.tr("Vận động trong"), def: 60 }, { k: "water", icon: "water_drop", title: I18n.tr("Uống nước trong"), def: 15 }]
                SettingRow {
                    id: brk
                    required property var modelData
                    visible: Breaks.on && Breaks.overlay && Config.get("breaks." + modelData.k, 0) > 0
                    icon: modelData.icon; title: modelData.title; description: I18n.tr("Thời gian đếm ngược trên màn hình nghỉ")
                    CfgSlider { from: 5; to: 300; stepSize: 5; suffix: I18n.tr(" giây"); key: "breaks.seconds." + brk.modelData.k; def: brk.modelData.def }
                }
            }
            SettingRow {
                icon: "notification_important"; title: I18n.tr("Báo khi cửa sổ khuất cần chú ý"); description: I18n.tr("Tải xong, build xong, terminal kêu chuông… — bấm Mở để tới cửa sổ đó")
                CfgSwitch { key: "notifications.urgentWindows"; def: true }
            }
            SettingRow {
                icon: "image"; title: I18n.tr("Ảnh lớn trong thông báo"); description: I18n.tr("Bìa nhạc, ảnh chụp màn hình… hiện lớn dưới nội dung; ảnh nhỏ (avatar) vẫn làm icon")
                CfgSwitch { key: "notifications.largeImages"; def: true }
            }
            SettingRow {
                icon: "screen_record"; title: I18n.tr("Tự Không làm phiền khi quay / chia sẻ màn hình"); description: I18n.tr("Thông báo không lọt vào video hay màn hình đang chia sẻ (vẫn lưu lịch sử)")
                CfgSwitch { key: "notifications.dndWhileRecording"; def: true }
            }
            SettingRow {
                icon: "fullscreen"; title: I18n.tr("Tự Không làm phiền khi toàn màn hình"); description: I18n.tr("Xem phim, chơi game: chỉ thông báo khẩn mới hiện")
                CfgSwitch { key: "notifications.dndFullscreen"; def: false }
            }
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
                CfgSwitch { key: "notifications.respectApp"; def: true }
            }
            SettingRow {
                icon: "stacks"; title: I18n.tr("Số popup tối đa")
                CfgSlider { from: 1; to: 10; stepSize: 1; key: "notifications.maxToasts"; def: 5 }
            }
            SettingRow {
                icon: "notifications_active"; title: I18n.tr("Âm báo")
                CfgSwitch { key: "notifications.sound"; def: true }
            }
            SettingRow {
                icon: "notifications_paused"; title: I18n.tr("Kêu cả với thông báo mức thấp")
                CfgSwitch { key: "notifications.soundLow"; def: false }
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
                CfgSlider { from: 10; to: 300; stepSize: 10; key: "notifications.history"; def: 100 }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "OSD" }
            SettingRow {
                icon: "volume_down"; title: I18n.tr("Hiện OSD"); description: I18n.tr("Âm lượng, độ sáng và các mục bên dưới")
                CfgSwitch { key: "osd.enabled"; def: true }
            }
            SettingRow {
                icon: "vertical_align_bottom"; title: I18n.tr("Vị trí")
                Segmented { options: [{ value: "top", label: I18n.tr("Trên") }, { value: "bottom", label: I18n.tr("Dưới") }]; value: Config.get("osd.position", "bottom"); onPicked: v => Config.set("osd.position", v) }
            }
            SettingRow {
                icon: "timer"; title: I18n.tr("Thời gian hiện")
                CfgSlider { from: 500; to: 5000; stepSize: 100; suffix: " ms"; key: "osd.timeout"; def: 1500 }
            }
            SettingRow {
                icon: "keyboard_capslock"; title: "Caps Lock / Num Lock"
                CfgSwitch { key: "osd.locks"; def: true }
            }
            SettingRow {
                icon: "language"; title: I18n.tr("Đổi kiểu bàn phím")
                CfgSwitch { key: "osd.layout"; def: true }
            }
            SettingRow {
                icon: "translate"; title: I18n.tr("Đổi bộ gõ (fcitx5)")
                CfgSwitch { key: "osd.inputMethod"; def: true }
            }
            SettingRow {
                icon: "mic_off"; title: I18n.tr("Tắt / bật micro")
                CfgSwitch { key: "osd.mic"; def: true }
            }
            SettingRow {
                icon: "mouse"; title: I18n.tr("Đổi tốc độ rê chuột (DPI)"); description: I18n.tr("Khi bấm nút DPI trên chuột Razer")
                CfgSwitch { key: "osd.mouseDpi"; def: true }
            }
            Repeater {
                model: [{ k: "touchpad", icon: "touchpad_mouse", t: I18n.tr("Bật / tắt touchpad") }, { k: "power", icon: "speed", t: I18n.tr("Đổi chế độ nguồn") },
                        { k: "dnd", icon: "do_not_disturb_on", t: I18n.tr("Không làm phiền") }, { k: "caffeine", icon: "coffee", t: I18n.tr("Giữ màn hình sáng") },
                        { k: "airplane", icon: "airplanemode_active", t: I18n.tr("Chế độ máy bay") }, { k: "workspace", icon: "view_carousel", t: I18n.tr("Chuyển workspace") }]
                SettingRow {
                    id: tgRow
                    required property var modelData
                    icon: modelData.icon; title: modelData.t
                    StyledSwitch {
                        readonly property var cur: O.toggles(Config.get("osd.toggles", ({})))
                        checked: cur[tgRow.modelData.k]
                        onToggled: { const c = Object.assign({}, cur); c[tgRow.modelData.k] = checked; Config.set("osd.toggles", c); }
                    }
                }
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

            AppPicker {
                Layout.fillWidth: true
                Layout.topMargin: Theme.spacing.small
                title: I18n.tr("Tắt thông báo của ứng dụng")
                placeholder: I18n.tr("Chọn ứng dụng hoặc nhập tên như trong thông báo (VD: discord, Spotify)")
                maxListHeight: 220
                exclude: Notifs.muted
                onPicked: id => {
                    const e = Apps.lookup(id);
                    const k = (e?.name || id).trim();
                    if (k && !Notifs.isMuted(k)) Notifs.toggleMuted(k);
                }
            }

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
                description: I18n.tr("Chọn game / ứng dụng bên dưới, hoặc gõ mẫu * (vd. steam_app_*) rồi Enter")
                onVisibleChanged: if (visible) Games.ensure()
                Component.onCompleted: if (visible) Games.ensure()
            }
            AppListPicker {
                visible: GameMode.autoCfg.mode === "apps"
                Layout.fillWidth: true
                Layout.leftMargin: Theme.padding.extraLarge
                title: ""
                items: GameMode.autoCfg.apps
                extra: Games.list.map(g => ({
                    id: g.source === "steam" ? "steam_app_" + g.id : g.id,
                    name: g.title,
                    comment: g.source === "steam" ? "Steam" : (g.runner || g.source),
                    icon: "sports_esports",
                    image: g.cover ? "file://" + g.cover : ""
                }))
                onAdded: id => {
                    const cur = GameMode.autoCfg.apps;
                    if (cur.indexOf(id) < 0) Config.set("gameMode.apps", cur.concat([id]));
                }
                onRemoved: id => Config.set("gameMode.apps", GameMode.autoCfg.apps.filter(x => x !== id))
            }
            SettingRow {
                visible: Battery.present && Battery.healthText !== ""
                icon: "battery_status_good"; title: I18n.tr("Sức khoẻ pin")
                description: Battery.healthText
            }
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
                CfgSlider { from: 0; to: 60; stepSize: 1; suffix: I18n.tr(" phút"); key: "idle.screenOffMinutes"; def: 10 }
            }
            SettingRow {
                icon: "brightness_low"; title: I18n.tr("Làm tối trước khi tắt màn hình hoặc khoá"); description: I18n.tr("0 = không làm tối")
                CfgSlider { from: 0; to: 120; stepSize: 5; suffix: " s"; key: "idle.dimSeconds"; def: 30 }
            }
            SettingRow {
                icon: "bedtime"; title: I18n.tr("Tự ngủ sau"); description: I18n.tr("0 = không tự ngủ")
                CfgSlider { from: 0; to: 180; stepSize: 5; suffix: I18n.tr(" phút"); key: "idle.suspendMinutes"; def: 0 }
            }
            SettingRow {
                icon: "lock_clock"; title: I18n.tr("Khoá màn hình khi rảnh"); description: I18n.tr("0 = không tự khoá")
                CfgSlider { from: 0; to: 60; stepSize: 1; suffix: I18n.tr(" phút"); key: "idle.lockMinutes"; def: 0 }
            }
            SettingRow {
                icon: "hourglass_bottom"; title: I18n.tr("Khoảng ân hạn sau khi tự khoá")
                description: I18n.tr("Trong vài giây đầu sau khi màn hình tự khoá vì rảnh, nhấn phím, bấm hay di chuột là mở, không cần mật khẩu. Khoá bằng tay, trước khi ngủ hay sau khi thức dậy luôn cần mật khẩu")
                ChipPicker {
                    value: Config.get("idle.lockGrace", 0)
                    options: LK.GRACE_CHOICES.map(n => ({ value: n, label: n === 0 ? I18n.tr("Tắt") : n + " s" }))
                    onPicked: v => Config.set("idle.lockGrace", v)
                }
            }
            SettingRow {
                visible: Battery.present
                icon: "battery_alert"; title: I18n.tr("Mốc riêng khi chạy pin"); description: I18n.tr("Rút sạc thì dùng 4 mốc dưới thay cho 4 mốc trên")
                CfgSwitch { key: "idle.battery.enabled"; def: false }
            }
            SettingRow {
                visible: Battery.present && Config.get("idle.battery.enabled", false)
                icon: "desktop_access_disabled"; title: I18n.tr("Chạy pin: tắt màn hình sau"); description: I18n.tr("0 = không tắt")
                CfgSlider { from: 0; to: 60; stepSize: 1; suffix: I18n.tr(" phút"); key: "idle.battery.screenOffMinutes"; def: 5 }
            }
            SettingRow {
                visible: Battery.present && Config.get("idle.battery.enabled", false)
                icon: "brightness_low"; title: I18n.tr("Chạy pin: làm tối trước"); description: I18n.tr("0 = không làm tối")
                CfgSlider { from: 0; to: 120; stepSize: 5; suffix: " s"; key: "idle.battery.dimSeconds"; def: 30 }
            }
            SettingRow {
                visible: Battery.present && Config.get("idle.battery.enabled", false)
                icon: "bedtime"; title: I18n.tr("Chạy pin: tự ngủ sau"); description: I18n.tr("0 = không tự ngủ")
                CfgSlider { from: 0; to: 180; stepSize: 5; suffix: I18n.tr(" phút"); key: "idle.battery.suspendMinutes"; def: 15 }
            }
            SettingRow {
                visible: Battery.present && Config.get("idle.battery.enabled", false)
                icon: "lock_clock"; title: I18n.tr("Chạy pin: khoá màn hình khi rảnh"); description: I18n.tr("0 = không tự khoá")
                CfgSlider { from: 0; to: 60; stepSize: 1; suffix: I18n.tr(" phút"); key: "idle.battery.lockMinutes"; def: 0 }
            }
            SettingRow {
                icon: "lock"; title: I18n.tr("Khoá màn hình trước khi ngủ"); description: I18n.tr("Cả khi ngủ do gập máy, menu nguồn hay cách khác")
                CfgSwitch { key: "idle.lockBeforeSleep"; def: true }
            }
            SettingRow {
                icon: "fingerprint"; title: I18n.tr("Mở khoá bằng vân tay"); description: I18n.tr("Cần fprintd và một ngón đã đăng ký (đăng ký ngay bên dưới); mật khẩu vẫn dùng được")
                CfgSwitch { key: "idle.lockFingerprint"; def: true }
            }
            FingerprintEditor { Layout.fillWidth: true }
            SettingRow {
                icon: "play_circle"; title: I18n.tr("Không tắt màn hình khi phát media")
                CfgSwitch { key: "idle.inhibitWhenMedia"; def: true }
            }
            SettingRow {
                icon: "coffee"; title: I18n.tr("Giữ màn hình sáng khi mở app")
                description: I18n.tr("Chọn ứng dụng bên dưới, hoặc gõ mẫu * (vd. mpv, *totem) rồi Enter")
            }
            AppListPicker {
                Layout.fillWidth: true
                Layout.leftMargin: Theme.padding.extraLarge
                title: ""
                items: Config.get("idle.caffeineApps", [])
                onAdded: id => {
                    const cur = Config.get("idle.caffeineApps", []);
                    if (cur.indexOf(id) < 0) Config.set("idle.caffeineApps", cur.concat([id]));
                }
                onRemoved: id => Config.set("idle.caffeineApps", Config.get("idle.caffeineApps", []).filter(x => x !== id))
            }
            SettingRow {
                icon: "power"; title: I18n.tr("Tự động tắt màn hình / ngủ")
                CfgSwitch { key: "idle.enabled"; def: true }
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
            LidSection { Layout.fillWidth: true }
        }
    }
}
