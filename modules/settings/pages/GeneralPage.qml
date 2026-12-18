import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."
import "../../../lib/usage.js" as U
import "../../../lib/features.js" as Features
import "../../../lib/qstiles.js" as Qs
import "../../../lib/weather.js" as Wx
import "../../../lib/hooks.js" as Hk
import "../../../lib/syslocale.js" as Lc

ColumnLayout {
    id: page
    spacing: Theme.spacing.small
    Component.onCompleted: { Presets.refresh(); SysLocale.ensure(); }   // (6.127: the locales)


    // 6.84: commands at idle thresholds (hooks.idle, lib/hooks.js; services/Hooks.qml)
    function setIdle(list: var): void {
        const cur = Config.get("hooks", ({}));
        const next = Object.assign({}, cur);
        const l = Hk.idleList(list);
        if (l.length) next.idle = l; else delete next.idle;
        Config.set("hooks", next);
    }
    readonly property var idleCmds: Hk.idleList(Config.get("hooks", ({})).idle)

    // the sections as tabs (6.158: one shown at a time, not one long page)
    SettingTabs {
        tabs: [{ label: I18n.tr("Chung"), icon: "tune" }, { label: I18n.tr("Tiện ích"), icon: "widgets" }, { label: I18n.tr("Tính năng"), icon: "extension" }, { label: I18n.tr("Phiên & thùng rác"), icon: "history" }, { label: I18n.tr("Cấu hình"), icon: "save" }, { label: I18n.tr("Lệnh theo sự kiện"), icon: "bolt" }]
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Chung" }
            StyledText { text: I18n.tr("Ngôn ngữ"); font.weight: Font.DemiBold }
            TilePicker {
                tileWidth: 160
                previewHeight: 44
                translate: false
                value: I18n.lang
                options: I18n.langs.map(l => ({ value: l.id, label: l.label }))
                preview: StyledText { text: (I18n.langs.find(l => l.id === parent.optValue)?.sample ?? ""); size: "large"; font.weight: Font.Bold; color: Theme.colors.m3onSurface }
                onPicked: v => Config.set("appearance.language", v)
            }
            // 6.127: region & formats of every app (lib/syslocale.js, services/SysLocale.qml) — each category a
            // row of tiles showing a sample in that locale; "" = the system's (/etc/locale.conf)
            StyledText { text: I18n.tr("Vùng & định dạng"); font.weight: Font.DemiBold; Layout.topMargin: Theme.spacing.normal }
            StyledText {
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
                text: SysLocale.changed ? I18n.tr("Đã lưu — áp dụng cho mọi ứng dụng từ lần đăng nhập sau")
                    : I18n.tr("Cho mọi ứng dụng (ngày giờ, số, tiền tệ…), không cần quyền quản trị; áp dụng từ lần đăng nhập sau. Chỉ hiện các locale đã tạo trên máy (locale-gen).")
            }
            Repeater {
                model: Lc.CATEGORIES
                ColumnLayout {
                    id: cat
                    required property var modelData
                    Layout.fillWidth: true
                    spacing: 2
                    StyledText {
                        text: I18n.tr(cat.modelData.label) + "  ·  " + I18n.tr("đang dùng: ") + SysLocale.inUse(cat.modelData.key)
                        size: "small"; color: Theme.colors.m3onSurfaceVariant
                    }
                    TilePicker {
                        tileWidth: 150
                        previewHeight: 40
                        translate: false
                        value: SysLocale.choice[cat.modelData.key] ?? ""
                        options: [{ value: "", label: I18n.tr("Theo hệ thống") }].concat(SysLocale.locales.filter(l => l !== "C" && l !== "POSIX").map(l => ({ value: l, label: l })))
                        preview: StyledText {
                            readonly property string loc: parent.optValue || SysLocale.inUse(cat.modelData.key)
                            readonly property var q: Qt.locale(Lc.qtName(loc))
                            text: ({
                                LANG: q.nativeLanguageName || loc,
                                LC_TIME: new Date(2026, 11, 31, 18, 5).toLocaleString(q, Locale.ShortFormat),
                                LC_NUMERIC: Number(1234567.89).toLocaleString(q, "f", 2),
                                LC_MONETARY: Number(1234.5).toLocaleCurrencyString(q),
                                LC_PAPER: Lc.paper(loc),
                                LC_MEASUREMENT: q.measurementSystem === Locale.MetricSystem ? "cm · kg · °C" : "in · lb · °F"
                            })[cat.modelData.key] ?? ""
                            font.weight: Font.Bold
                            color: Theme.colors.m3onSurface
                        }
                        onPicked: v => SysLocale.set(cat.modelData.key, v)
                    }
                }
            }
            SettingRow {
                icon: "zoom_in"; title: I18n.tr("Tỉ lệ giao diện"); description: I18n.tr("Phóng to / thu nhỏ bar, panel, chữ, bo góc (0.75 – 2)")
                ValueSlider { from: 0.75; to: 2; stepSize: 0.05; decimals: 2; suffix: "×"; value: Config.get("appearance.scale", 1); onMoved: v => Config.set("appearance.scale", Math.round(v * 100) / 100) }
            }
            // 6.85: density — a tile each with rows at that spacing
            StyledText { text: I18n.tr("Mật độ giao diện"); font.weight: Font.DemiBold }
            TilePicker {
                tileWidth: 150
                previewHeight: 72
                value: Theme.density
                translate: false
                options: [{ value: "compact", label: I18n.tr("Gọn") }, { value: "normal", label: I18n.tr("Vừa") }, { value: "spacious", label: I18n.tr("Thoáng") }]
                preview: Column {
                    readonly property real k: parent.optValue === "compact" ? 0.7 : parent.optValue === "spacious" ? 1.35 : 1
                    spacing: Math.round(6 * k)
                    Repeater {
                        model: 3
                        Rectangle {
                            width: 110; height: Math.round(10 + 6 * parent.k); radius: 4
                            color: Theme.colors.m3surfaceContainerHighest
                            Rectangle { x: Math.round(5 * parent.parent.k); anchors.verticalCenter: parent.verticalCenter; width: 40; height: 4; radius: 2; color: Theme.colors.m3primary }
                        }
                    }
                }
                onPicked: v => Config.set("appearance.density", v)
            }
            SettingRow {
                icon: "account_circle"; title: I18n.tr("Ảnh đại diện"); description: I18n.tr("Đường dẫn ảnh (trống = ~/.face)")
                Avatar { size: 36 }
                PathBox { boxWidth: 300; filters: [I18n.tr("Ảnh") + " | *.jpg *.jpeg *.png *.webp *.svg *.gif"]; text: Config.get("general.avatar", ""); onCommitted: t => Config.set("general.avatar", t.trim()) }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Thời tiết" }
            // 6.112.2: where the machine is, from its IP (services/AutoLocation.qml)
            SettingRow {
                icon: "my_location"; title: I18n.tr("Vị trí tự động")
                description: AutoLocation.found ? I18n.tr("Đang ở: ") + [AutoLocation.found.city, AutoLocation.found.country].filter(x => x).join(", ")
                    : Config.get("location.auto", false) === true && Location.available && !Location.enabled ? I18n.tr("Dịch vụ định vị đang tắt (Cài đặt nhanh)")
                    : AutoLocation.error || I18n.tr("Theo địa chỉ IP (gửi tới ipinfo.io, dự phòng ipapi.co); dùng cho thời tiết và múi giờ")
                CfgSwitch { key: "location.auto"; def: false }
            }
            SettingRow {
                enabled: Config.get("location.auto", false) === true; opacity: enabled ? 1 : 0.4
                icon: "near_me"; title: I18n.tr("Thời tiết theo vị trí"); description: I18n.tr("Không cần gõ thành phố; ô Thành phố dùng khi không tra được vị trí")
                CfgSwitch { key: "location.weather"; def: true }
            }
            SettingRow {
                icon: "location_city"; title: I18n.tr("Thành phố"); description: Weather.autoPlace ? I18n.tr("Đang theo vị trí: ") + (Weather.place || Weather.city) : Weather.place ? I18n.tr("Đang dùng: ") + Weather.place : (Weather.error || I18n.tr("Để trống để tắt thời tiết"))
                TextBox { boxWidth: 260; placeholder: I18n.tr("VD: Hà Nội"); text: Config.get("weather.city", ""); onCommitted: t => Config.set("weather.city", t.trim()) }
            }
            SettingRow {
                icon: "travel_explore"; title: I18n.tr("Thành phố khác"); description: I18n.tr("Ngăn bằng dấu phẩy; mỗi nơi một thẻ trong tab Thời tiết của dashboard (tối đa 6)")
                TextBox { boxWidth: 260; placeholder: I18n.tr("VD: Đà Nẵng, Tokyo"); text: (Config.get("weather.cities", []) ?? []).join(", "); onCommitted: t => Config.set("weather.cities", Wx.parseCities(t, Config.get("weather.city", ""))) }
            }
            SettingRow {
                icon: "thermostat"; title: I18n.tr("Đơn vị nhiệt độ")
                Segmented { options: [{ value: "c", label: "°C" }, { value: "f", label: "°F" }]; value: String(Config.get("weather.unit", "c")).toLowerCase(); onPicked: v => Config.set("weather.unit", v) }
            }
            SettingRow {
                icon: "update"; title: I18n.tr("Cập nhật mỗi")
                CfgSlider { from: 5; to: 180; stepSize: 5; suffix: I18n.tr(" phút"); key: "weather.interval"; def: 30 }
            }
            SettingRow {
                icon: "warning"; title: I18n.tr("Thông báo cảnh báo thời tiết"); description: I18n.tr("Nóng, UV cao, mưa to, dông, gió mạnh, rét, tuyết — hôm nay và ngày mai, suy từ dự báo")
                StyledSwitch { checked: Config.get("weather.alerts", true) === true; onToggled: Config.set("weather.alerts", checked) }
            }

            // replay buffer (5.42): gpu-screen-recorder only; saved from Quick settings, the bar chip or IPC
            SectionTitle { text: "Ghi lại liên tục" }
            SettingRow {
                icon: "replay"; title: I18n.tr("Ghi lại liên tục")
                description: Recorder.replayAvailable
                    ? I18n.tr("Giữ vài giây vừa qua của màn hình trong RAM, chỉ ghi ra tệp khi bạn bấm lưu (bar, Bảng hệ thống hoặc qs ipc call record saveReplay). Tự dừng khi khoá màn hoặc chạy pin; chip trên bar luôn hiện khi đang ghi")
                    : I18n.tr("Cần gpu-screen-recorder (nhóm tuỳ chọn record)")
                StyledSwitch { enabled: Recorder.replayAvailable; checked: Recorder.replayEnabled; onToggled: Config.set("recorder.replay", checked) }
            }
            SettingRow {
                icon: "timer"; title: I18n.tr("Độ dài đoạn lưu")
                description: I18n.tr("Khoảng 110 MB RAM mỗi phút")
                ValueSlider { from: 5; to: 600; stepSize: 5; suffix: I18n.tr(" giây"); value: Recorder.replaySeconds; onMoved: v => Config.set("recorder.replaySeconds", Math.round(v)) }
            }
            SettingRow {
                icon: "volume_up"; title: I18n.tr("Thu cả âm thanh máy phát")
                description: I18n.tr("Âm thanh từ loa / tai nghe, không bao giờ thu micro")
                StyledSwitch { checked: Recorder.replayAudio; onToggled: Config.set("recorder.replayAudio", checked) }
            }

            // Pomodoro (5.45): Quick actions → Timer
            SectionTitle { text: "Pomodoro" }
            Repeater {
                model: [{ k: "focus", icon: "nutrition", t: I18n.tr("Tập trung"), lo: 5, hi: 120 }, { k: "short", icon: "coffee", t: I18n.tr("Nghỉ ngắn"), lo: 1, hi: 30 },
                        { k: "long", icon: "weekend", t: I18n.tr("Nghỉ dài"), lo: 5, hi: 60 }]
                SettingRow {
                    required property var modelData
                    icon: modelData.icon; title: modelData.t
                    ValueSlider { from: modelData.lo; to: modelData.hi; stepSize: 1; suffix: I18n.tr(" phút"); value: Countdown.pomoCfg[modelData.k]; onMoved: v => Config.set("timer.pomodoro." + modelData.k, Math.round(v)) }
                }
            }
            SettingRow {
                icon: "repeat"; title: I18n.tr("Nghỉ dài sau mỗi")
                ValueSlider { from: 2; to: 8; stepSize: 1; suffix: I18n.tr(" lượt"); value: Countdown.pomoCfg.every; onMoved: v => Config.set("timer.pomodoro.every", Math.round(v)) }
            }

            // Focus mode (5.54): system panel → Tập trung, launcher, IPC focus toggle
            SectionTitle { text: I18n.tr("Chế độ tập trung") }
            Repeater {
                model: [{ k: "hideBars", icon: "fullscreen", t: I18n.tr("Ẩn bar và dock"), d: I18n.tr("Tự ẩn khi đang tập trung, hiện lại khi chạm mép màn hình") },
                        { k: "pomodoro", icon: "nutrition", t: I18n.tr("Chạy Pomodoro"), d: I18n.tr("Bắt đầu một Pomodoro cùng lúc với chế độ tập trung") },
                        { k: "endWithPomodoro", icon: "timer_off", t: I18n.tr("Dừng Pomodoro là hết tập trung"), d: I18n.tr("Dừng hẹn giờ Pomodoro thì chế độ tập trung cũng tắt") }]
                SettingRow {
                    required property var modelData
                    icon: modelData.icon; title: modelData.t; description: modelData.d
                    StyledSwitch { checked: Config.get("timer.focus." + modelData.k, true) !== false; onToggled: Config.set("timer.focus." + modelData.k, checked) }
                }
            }

            // big optional parts turned off whole (lib/features.js): not created at all while off
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Tính năng" }
            StyledText {
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
                text: I18n.tr("Tắt phần không dùng: shell không tạo nó (không cửa sổ, không tiến trình, không tốn bộ nhớ), panel không mở và nút trên bar ẩn đi. Module bar, widget desktop, dock… bật tắt ở trang riêng của chúng.")
            }
            Repeater {
                model: Features.FEATURES
                SettingRow {
                    required property var modelData
                    icon: modelData.icon; title: I18n.tr(modelData.label)
                    description: I18n.tr(modelData.desc)
                    StyledSwitch { checked: Features.on(Config.get("features", {}), modelData.id); onToggled: Config.set("features." + modelData.id, checked) }
                }
            }

            // 6.52: the system panel's tiles — shown or not, in which order (lib/qstiles.js)
            SectionTitle { text: "Ô bảng hệ thống" }
            StyledText {
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
                text: I18n.tr("Ô bật / tắt nhanh trong bảng hệ thống: công tắc ẩn / hiện, mũi tên đổi thứ tự. Ô của thứ máy không có (máy bay, VPN, điểm phát…) tự ẩn.")
            }
            Repeater {
                model: Qs.all(Config.get("syspanel.tiles", ({})), Qs.TILES.map(t => t.id))
                SettingRow {
                    id: tileRow
                    required property var modelData
                    required property int index
                    readonly property var meta: Qs.TILES.find(t => t.id === modelData.id)
                    icon: meta.icon; title: I18n.tr(meta.label)
                    IconButton { icon: "arrow_upward"; enabled: tileRow.index > 0; onClicked: Config.set("syspanel.tiles", Qs.move(Config.get("syspanel.tiles", ({})), Qs.TILES.map(t => t.id), tileRow.modelData.id, -1)) }
                    IconButton { icon: "arrow_downward"; enabled: tileRow.index < Qs.TILES.length - 1; onClicked: Config.set("syspanel.tiles", Qs.move(Config.get("syspanel.tiles", ({})), Qs.TILES.map(t => t.id), tileRow.modelData.id, 1)) }
                    StyledSwitch { checked: !tileRow.modelData.hidden; onToggled: Config.set("syspanel.tiles", Qs.toggle(Config.get("syspanel.tiles", ({})), tileRow.modelData.id)) }
                }
            }

            SectionTitle { text: "Thời gian dùng ứng dụng" }
            SettingRow {
                icon: "hourglass_top"; title: I18n.tr("Thống kê thời gian dùng ứng dụng")
                description: I18n.tr("Chỉ lưu tên ứng dụng (app id, không lưu tiêu đề cửa sổ) trên máy này, tệp chỉ bạn đọc được; không tính lúc khoá màn hoặc rời máy 5 phút; không gửi đi đâu")
                StyledSwitch { checked: Usage.enabled; onToggled: Config.set("usage.enabled", checked) }
            }
            // (still shown with usage off: what was kept can be wiped after turning it off — audit 4 R4#F5)
            SettingRow {
                icon: "auto_delete"; title: Usage.enabled ? I18n.tr("Giữ trong") : I18n.tr("Dữ liệu đã lưu")
                Segmented {
                    visible: Usage.enabled
                    options: [{ value: 7, label: I18n.tr("7 ngày") }, { value: 30, label: I18n.tr("30 ngày") }, { value: 90, label: I18n.tr("90 ngày") }]
                    value: Usage.keepDays
                    onPicked: v => Config.set("usage.keepDays", v)
                }
                Chip {
                    property bool armed: false
                    text: armed ? I18n.tr("Bấm lần nữa để xoá") : I18n.tr("Xoá hết")
                    icon: "delete_sweep"
                    selected: armed
                    onClicked: { if (armed) Usage.clear(); armed = !armed; }
                }
            }
            ColumnLayout {
                id: usageList
                visible: Usage.enabled
                Layout.fillWidth: true
                spacing: 4
                property int days: 1
                readonly property var rows: Usage.top(days, 10)
                Segmented {
                    options: [{ value: 1, label: I18n.tr("Hôm nay") }, { value: 7, label: I18n.tr("7 ngày") }, { value: 30, label: I18n.tr("30 ngày") }]
                    value: usageList.days
                    onPicked: v => usageList.days = v
                }
                StyledText { visible: usageList.rows.length === 0; text: I18n.tr("Chưa có số liệu"); size: "small"; color: Theme.colors.m3onSurfaceVariant }
                Repeater {
                    model: usageList.rows
                    RowLayout {
                        id: ur
                        required property var modelData
                        readonly property var entry: Apps.lookup(modelData.app)
                        readonly property var t: U.hm(modelData.secs)
                        Layout.fillWidth: true
                        spacing: Theme.spacing.small
                        IconImage { implicitSize: 22; source: Icons.path(ur.entry?.icon ?? ur.modelData.app, "application-x-executable") }
                        StyledText { Layout.preferredWidth: 180; text: ur.entry?.name ?? ur.modelData.app; elide: Text.ElideRight }
                        StyledRect {
                            Layout.fillWidth: true
                            implicitHeight: 8
                            radius: 4
                            color: Theme.colors.m3surfaceContainerHighest
                            StyledRect { width: parent.width * ur.modelData.share; height: parent.height; radius: 4; color: Theme.colors.m3primary }
                        }
                        StyledText {
                            Layout.preferredWidth: 90
                            horizontalAlignment: Text.AlignRight
                            text: ur.t.h > 0 ? I18n.tr("%1 giờ %2 phút").arg(ur.t.h).arg(ur.t.m) : ur.t.m > 0 ? I18n.tr("%1 phút").arg(ur.t.m) : I18n.tr("< 1 phút")
                            size: "small"; color: Theme.colors.m3onSurfaceVariant
                        }
                        // 6.70.1: limit this app (1 h to start; changed below)
                        IconButton {
                            icon: "timer"; padding: 4
                            enabled: !(ur.modelData.app in Usage.limits)
                            tooltip: I18n.tr("Giới hạn mỗi ngày")
                            onClicked: Config.set("usage.limits", U.setLimit(Usage.limits, ur.modelData.app, 60))
                        }
                    }
                }
            }
            // 6.70.1: the daily limits (6.70: services/Usage.qml, modules/breaks/LimitOverlay.qml)
            SettingRow {
                visible: Usage.enabled
                icon: "timer"; title: I18n.tr("Giới hạn mỗi ngày")
                description: Object.keys(Usage.limits).length ? I18n.tr("Hết giờ: màn hình bị phủ, chọn đóng app, thêm 5 phút hoặc bỏ giới hạn hôm nay; báo trước 5 phút")
                                                               : I18n.tr("Bấm ⏱ ở một app bên trên để đặt giới hạn")
            }
            Repeater {
                model: Usage.enabled ? Object.keys(Usage.limits).sort() : []
                RowLayout {
                    id: lr
                    required property string modelData
                    readonly property var entry: Apps.lookup(modelData)
                    readonly property int mins: Usage.limits[modelData] ?? 0
                    readonly property var t: U.hm(mins * 60)
                    Layout.fillWidth: true
                    spacing: Theme.spacing.small
                    IconImage { implicitSize: 22; source: Icons.path(lr.entry?.icon ?? lr.modelData, "application-x-executable") }
                    StyledText { Layout.fillWidth: true; text: lr.entry?.name ?? lr.modelData; elide: Text.ElideRight }
                    IconButton { icon: "remove"; padding: 4; enabled: lr.mins > 5; onClicked: Config.set("usage.limits", U.setLimit(Usage.limits, lr.modelData, U.stepMinutes(lr.mins, -1))) }
                    StyledText {
                        Layout.preferredWidth: 90
                        horizontalAlignment: Text.AlignHCenter
                        text: lr.t.h > 0 ? I18n.tr("%1 giờ %2 phút").arg(lr.t.h).arg(lr.t.m) : I18n.tr("%1 phút").arg(lr.t.m)
                    }
                    IconButton { icon: "add"; padding: 4; enabled: lr.mins < 1440; onClicked: Config.set("usage.limits", U.setLimit(Usage.limits, lr.modelData, U.stepMinutes(lr.mins, 1))) }
                    IconButton { icon: "delete"; padding: 4; tooltip: I18n.tr("Xoá"); onClicked: Config.set("usage.limits", U.setLimit(Usage.limits, lr.modelData, 0)) }
                }
            }

            // 6.32: save / bring back the open windows (services/WinSession.qml)
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Phiên làm việc" }
            SettingRow {
                icon: "save"; title: I18n.tr("Cửa sổ đang mở")
                description: WinSession.saved ? I18n.tr("Đã lưu %1 cửa sổ lúc %2").arg(WinSession.saved.windows.length).arg(Qt.formatDateTime(new Date(WinSession.saved.at), "dd/MM hh:mm")) : I18n.tr("Chưa lưu")
                Chip { text: I18n.tr("Lưu"); icon: "save"; onClicked: WinSession.save() }
                Chip { text: I18n.tr("Khôi phục"); icon: "restore"; enabled: WinSession.saved !== null; onClicked: WinSession.restore() }
            }
            SettingRow {
                icon: "power_settings_new"; title: I18n.tr("Tự lưu khi tắt máy hoặc đăng xuất")
                description: I18n.tr("Khi dùng menu nguồn của shell")
                CfgSwitch { key: "winSession.autoSave"; def: false }
            }
            SettingRow {
                icon: "restart_alt"; title: I18n.tr("Tự mở lại lúc đăng nhập")
                description: I18n.tr("Mở lại ứng dụng đã lưu và đưa về đúng màn hình, workspace")
                CfgSwitch { key: "winSession.autoRestore"; def: false }
            }

            // 6.28: the home trash (services/Trash.qml, lib/trash.js)
            SectionTitle { text: "Thùng rác" }
            SettingRow {
                id: trashRow
                property bool confirm: false
                icon: "delete"; title: I18n.tr("Thùng rác")
                description: (Trash.count === 0 ? I18n.tr("Trống") : I18n.tr("%1 mục").arg(Trash.count)) + (Trash.error ? " · " + Trash.error : "")
                Component.onCompleted: Trash.load()
                Chip { text: I18n.tr("Mở"); icon: "folder_open"; onClicked: Trash.open() }
                Chip {
                    visible: Trash.count > 0
                    text: trashRow.confirm ? I18n.tr("Bấm lần nữa để xoá hẳn") : I18n.tr("Đổ thùng rác")
                    icon: "delete_forever"; selected: trashRow.confirm
                    enabled: !Trash.busy
                    onClicked: { if (trashRow.confirm) { trashRow.confirm = false; Trash.empty(); } else trashRow.confirm = true; }
                }
            }
            SettingRow {
                icon: "auto_delete"; title: I18n.tr("Tự xoá hẳn sau")
                description: I18n.tr("Mục nằm trong thùng rác quá số ngày này được xoá hẳn, kiểm mỗi ngày; 0 = không tự xoá")
                CfgSlider { from: 0; to: 90; stepSize: 1; suffix: I18n.tr(" ngày"); key: "trash.autoDays"; def: 0 }
            }
            Repeater {
                model: Trash.entries.slice(0, 15)
                SettingRow {
                    id: trashItem
                    required property var modelData
                    Layout.leftMargin: Theme.padding.extraLarge
                    icon: "draft"; title: modelData.name
                    description: modelData.path + (modelData.deleted ? " · " + Qt.formatDateTime(new Date(modelData.deleted), "dd/MM/yyyy hh:mm") : "")
                    IconButton { icon: "restore_from_trash"; padding: 4; enabled: !Trash.busy; onClicked: Trash.restore(trashItem.modelData) }
                }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Cấu hình đã lưu" }
            StyledText {
                Layout.fillWidth: true
                text: I18n.tr("Lưu cài đặt hiện tại thành một preset để chuyển qua lại hoặc chia sẻ. Không lưu: API key của AI, thành phố thời tiết, ảnh đại diện, terminal, hồ sơ màn hình, luật thông báo, các mốc khoá màn và tự khoá, lệnh theo sự kiện, hành động chuột của bar — áp dụng preset luôn giữ các mục đó của máy này. Mô-đun bar tuỳ biến (có lệnh chạy) chỉ đi kèm khi bật “Kèm lệnh”, và khi áp dụng một preset có lệnh mới, shell hiện các lệnh đó để bạn đồng ý trước.")
                size: "small"; color: Theme.colors.m3onSurfaceVariant; wrapMode: Text.Wrap
            }
            SettingRow {
                icon: "save"; title: I18n.tr("Lưu cài đặt hiện tại")
                TextBox { id: pname; boxWidth: 220; placeholder: I18n.tr("Tên preset") }
                Chip { text: I18n.tr("Lưu"); icon: "save"; selected: true; onClicked: { Presets.save(pname.text || "Preset " + Qt.formatDateTime(new Date(), "dd/MM hh:mm"), withCmds.selected); pname.text = ""; } }
            }
            SettingRow {
                icon: "ios_share"; title: I18n.tr("Xuất cấu hình ra tệp"); description: I18n.tr("Một tệp ~/sell-config-<ngày>.json để chuyển sang máy khác — không gồm các mục riêng nêu trên, nên không thay được bản sao lưu")
                Chip { id: withCmds; text: I18n.tr("Kèm lệnh"); icon: selected ? "check_box" : "check_box_outline_blank"; tooltip: I18n.tr("Kèm các mô-đun bar tuỳ biến (lệnh shell) khi lưu / xuất"); onClicked: selected = !selected }
                Chip { text: I18n.tr("Xuất"); icon: "upload"; onClicked: Presets.exportCurrent(withCmds.selected) }
            }
            // a preset that would start commands: show them, apply only on yes (5.85)
            StyledRect {
                visible: Presets.pending !== null
                Layout.fillWidth: true
                implicitHeight: pendCol.implicitHeight + 2 * Theme.padding.normal
                radius: Theme.rounding.normal
                color: Qt.alpha(Theme.colors.m3errorContainer, 0.6)
                ColumnLayout {
                    id: pendCol
                    anchors.fill: parent
                    anchors.margins: Theme.padding.normal
                    spacing: Theme.spacing.small
                    StyledText {
                        Layout.fillWidth: true; wrapMode: Text.Wrap; font.weight: Font.DemiBold
                        text: I18n.tr("Preset “") + (Presets.pending?.name ?? "") + I18n.tr("” sẽ chạy các lệnh này trên bar. Chỉ đồng ý nếu bạn tin nguồn của tệp:")
                    }
                    Repeater {
                        model: Presets.pending?.commands ?? []
                        StyledText {
                            required property var modelData
                            Layout.fillWidth: true; wrapMode: Text.WrapAnywhere; font.family: Theme.monoFamily; size: "small"
                            textFormat: Text.PlainText
                            // (shown: hidden / reordering characters made visible — audit 8 R2#H5)
                            text: (modelData.label ? modelData.label + ": " : "") + modelData.shown + (modelData.click ? I18n.tr("  · khi bấm: ") + modelData.clickShown : "") + (modelData.onUpdate ? I18n.tr("  · khi cập nhật: ") + modelData.updateShown : "") + (modelData.runIf ? I18n.tr("  · điều kiện: ") + modelData.runIfShown : "")
                        }
                    }
                    Flow {
                        Layout.fillWidth: true
                        spacing: Theme.spacing.small
                        Chip { text: I18n.tr("Áp dụng kèm lệnh"); icon: "warning"; onClicked: Presets.confirm(true) }
                        Chip { text: I18n.tr("Áp dụng, bỏ lệnh"); icon: "check"; selected: true; onClicked: Presets.confirm(false) }
                        Chip { text: I18n.tr("Huỷ"); icon: "close"; onClicked: Presets.cancel() }
                    }
                }
            }
            SettingRow {
                icon: "file_open"; title: I18n.tr("Nhập từ tệp"); description: I18n.tr("Đường dẫn tới tệp .json đã xuất")
                PathBox { id: ipath; boxWidth: 300; placeholder: "~/sell-preset.json"; filters: ["Preset | *.json"] }
                Chip { text: I18n.tr("Nhập"); icon: "download"; onClicked: if (ipath.text.trim()) Presets.importFile(ipath.text.trim()) }
            }
            StyledText { visible: Presets.message !== ""; text: Presets.message; color: Theme.colors.m3primary; size: "small" }
            StyledText { visible: Presets.list.length === 0; text: I18n.tr("Chưa có preset nào."); color: Theme.colors.m3onSurfaceVariant; size: "small" }
            Repeater {
                model: Presets.list
                SettingRow {
                    id: pr
                    required property var modelData
                    icon: "tune"
                    title: modelData.name
                    description: modelData.created ? Qt.formatDateTime(new Date(modelData.created), "dd/MM/yyyy hh:mm") : ""
                    Chip { text: I18n.tr("Áp dụng"); icon: "check"; selected: true; onClicked: Presets.apply(pr.modelData.file) }
                    IconButton { icon: "upload"; padding: 4; onClicked: Presets.exportFile(pr.modelData.file) }
                    IconButton { icon: "delete"; padding: 4; onClicked: Presets.remove(pr.modelData.file) }
                }
            }

            // 6.91: whole config.json in versions (services/ConfigBackup.qml, lib/cfgbackup.js) — everything,
            // the private parts too, unlike a preset; restoring one keeps the current config as a version first
            SectionTitle { text: "Sao lưu cấu hình" }
            StyledText {
                Layout.fillWidth: true
                text: I18n.tr("Bản sao đầy đủ của config.json (gồm cả các mục riêng mà preset bỏ qua) trong ~/.local/state/hoangducdt/config-backups. Khôi phục một bản thì cấu hình hiện tại được sao lưu trước. Lệnh: qs -c hoangducdt ipc call config backup | backups | restore <tên>")
                size: "small"; color: Theme.colors.m3onSurfaceVariant; wrapMode: Text.Wrap
            }
            SettingRow {
                icon: "history"; title: I18n.tr("Tự sao lưu")
                description: I18n.tr("Chỉ khi cấu hình đã đổi so với bản gần nhất")
                Segmented {
                    options: [{ value: 0, label: I18n.tr("Không") }, { value: 1, label: I18n.tr("Mỗi giờ") }, { value: 24, label: I18n.tr("Mỗi ngày") }, { value: 168, label: I18n.tr("Mỗi tuần") }]
                    value: ConfigBackup.every
                    onPicked: v => Config.set("configBackup.every", v)
                }
            }
            SettingRow {
                icon: "inventory_2"; title: I18n.tr("Giữ bao nhiêu bản")
                ValueSlider { from: 3; to: 100; stepSize: 1; value: ConfigBackup.keep; onMoved: v => Config.set("configBackup.keep", Math.round(v)) }
                Chip { text: I18n.tr("Sao lưu ngay"); icon: "backup"; selected: true; onClicked: ConfigBackup.backup() }
            }
            StyledText { visible: ConfigBackup.message !== ""; text: ConfigBackup.message; color: Theme.colors.m3primary; size: "small" }
            StyledText { visible: ConfigBackup.listed && ConfigBackup.list.length === 0; text: I18n.tr("Chưa có bản sao lưu nào."); color: Theme.colors.m3onSurfaceVariant; size: "small" }
            Repeater {
                model: ConfigBackup.list.slice(0, 10)
                SettingRow {
                    id: cb
                    required property var modelData
                    icon: "settings_backup_restore"
                    title: Qt.formatDateTime(new Date(modelData.time), "dd/MM/yyyy hh:mm:ss")
                    description: modelData.file
                    Chip { text: I18n.tr("Khôi phục"); icon: "restore"; onClicked: ConfigBackup.restore(cb.modelData.file) }
                }
            }

            // 6.56: the user's command per shell event (lib/hooks.js; run by services/Hooks.qml)
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Lệnh theo sự kiện" }
            StyledText {
                Layout.fillWidth: true; wrapMode: Text.Wrap
                text: I18n.tr("Lệnh sh chạy khi sự kiện xảy ra, kèm biến SELL_EVENT và dữ liệu của sự kiện. Để trống = không chạy.")
                color: Theme.colors.m3onSurfaceVariant
            }
            Repeater {
                model: [
                    { ev: "startup", icon: "power_settings_new", title: I18n.tr("Shell khởi động"), vars: "" },
                    { ev: "wallpaper", icon: "wallpaper", title: I18n.tr("Đổi hình nền"), vars: "SELL_PATH" },
                    { ev: "lock", icon: "lock", title: I18n.tr("Khoá màn hình"), vars: "" },
                    { ev: "unlock", icon: "lock_open", title: I18n.tr("Mở khoá"), vars: "" },
                    { ev: "power", icon: "power", title: I18n.tr("Cắm / rút sạc"), vars: "SELL_SOURCE=ac|battery" },
                    { ev: "battery", icon: "battery_alert", title: I18n.tr("Pin yếu"), vars: "SELL_LEVEL, SELL_STATE=low|critical" },
                    { ev: "wifi", icon: "wifi", title: I18n.tr("Đổi mạng Wi-Fi"), vars: "SELL_SSID" },
                    { ev: "sleep", icon: "bedtime", title: I18n.tr("Máy sắp ngủ"), vars: I18n.tr("không chờ lệnh chạy xong") },
                    { ev: "wake", icon: "wb_twilight", title: I18n.tr("Máy thức dậy"), vars: "" }
                ]
                SettingRow {
                    id: hookRow
                    required property var modelData
                    icon: modelData.icon
                    title: modelData.title
                    description: modelData.vars
                    InputPill {
                        id: hookField
                        implicitWidth: 300; implicitHeight: 36; fontSize: Theme.fontSize.normal
                        placeholder: I18n.tr("vd notify-send \"$SELL_EVENT\"")
                        text: Config.get("hooks", ({}))[hookRow.modelData.ev] ?? ""
                    }
                    Connections {
                        target: hookField.field
                        function onEditingFinished(): void {
                            const cur = Config.get("hooks", ({}));
                            if ((cur[hookRow.modelData.ev] ?? "") === hookField.text) return;
                            const next = Object.assign({}, cur);
                            if (hookField.text.trim()) next[hookRow.modelData.ev] = hookField.text;
                            else delete next[hookRow.modelData.ev];
                            Config.set("hooks", next);
                        }
                    }
                }
            }

            StyledText {
                Layout.fillWidth: true; Layout.topMargin: Theme.spacing.normal; wrapMode: Text.Wrap
                text: I18n.tr("Theo thời gian không dùng máy: một lệnh khi tới mốc (SELL_EVENT=idle) và / hoặc khi bạn quay lại (SELL_EVENT=active), kèm SELL_MINUTES. Không chạy khi có thứ giữ màn hình sáng (Giữ màn hình, app phát video…).")
                color: Theme.colors.m3onSurfaceVariant
            }
            Repeater {
                model: page.idleCmds
                SettingRow {
                    id: idleRow
                    required property var modelData
                    required property int index
                    icon: "hourglass_bottom"
                    title: I18n.tr("Sau %1 phút không dùng").arg(modelData.minutes)
                    InputPill {
                        id: idleRun
                        implicitWidth: 200; implicitHeight: 36; fontSize: Theme.fontSize.normal
                        placeholder: I18n.tr("Lệnh khi tới mốc")
                        text: idleRow.modelData.run
                    }
                    InputPill {
                        id: idleResume
                        implicitWidth: 200; implicitHeight: 36; fontSize: Theme.fontSize.normal
                        placeholder: I18n.tr("Lệnh khi quay lại")
                        text: idleRow.modelData.resume
                    }
                    Connections {
                        target: idleRun.field
                        function onEditingFinished(): void {
                            if (idleRun.text === idleRow.modelData.run) return;
                            page.setIdle(page.idleCmds.map((x, i) => i === idleRow.index ? Object.assign({}, x, { run: idleRun.text }) : x));
                        }
                    }
                    Connections {
                        target: idleResume.field
                        function onEditingFinished(): void {
                            if (idleResume.text === idleRow.modelData.resume) return;
                            page.setIdle(page.idleCmds.map((x, i) => i === idleRow.index ? Object.assign({}, x, { resume: idleResume.text }) : x));
                        }
                    }
                    IconButton {
                        icon: "delete"; padding: 4
                        onClicked: {
                            const d = idleRow.modelData, all = page.idleCmds;
                            page.setIdle(all.filter((x, i) => i !== idleRow.index));
                            Undo.push(I18n.tr("Đã xoá mốc %1 phút").arg(d.minutes), () => page.setIdle(Hk.idleList(Config.get("hooks", ({})).idle).concat([d])));
                        }
                    }
                }
            }
            SettingRow {
                visible: page.idleCmds.length < Hk.MAX_IDLE
                icon: "add"; title: I18n.tr("Thêm mốc"); description: I18n.tr("Số phút (1–600) và lệnh khi tới mốc")
                TextBox { id: idleMin; boxWidth: 70; placeholder: I18n.tr("phút") }
                TextBox { id: idleCmd; boxWidth: 220; placeholder: "playerctl pause"; onCommitted: idleAdd.clicked() }
                Chip {
                    id: idleAdd
                    text: I18n.tr("Thêm"); icon: "add"
                    enabled: /^\d+$/.test(idleMin.text.trim()) && idleCmd.text.trim() !== "" && !page.idleCmds.some(x => x.minutes === Number(idleMin.text.trim()))
                    onClicked: {
                        page.setIdle(page.idleCmds.concat([{ minutes: Number(idleMin.text.trim()), run: idleCmd.text, resume: "" }]));
                        idleMin.text = ""; idleCmd.text = "";
                    }
                }
            }
        }
    }
}
