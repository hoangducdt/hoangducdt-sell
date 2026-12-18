import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."
import "../../../lib/niriautostart.js" as NA
import "../../../lib/undo.js" as Un
import "../../../lib/launcher.js" as L
import "../../../lib/plymouth.js" as P
import "../../../lib/timezones.js" as TZ
import "../../../lib/icsremote.js" as R
import "../../../lib/diskwarn.js" as D

// Date & time, startup applications.
ColumnLayout {
    id: page

    spacing: Theme.spacing.small
    Component.onCompleted: { SysTime.refresh(); NetDrives.listRemotes(); OneDrive.watching = true; }
    Component.onDestruction: OneDrive.watching = false

    // the sections as tabs (one shown at a time)
    SettingTabs {
        tabs: [{ label: I18n.tr("Ngày & giờ"), icon: "event" }, { label: I18n.tr("Hình khởi động"), icon: "movie" }, { label: I18n.tr("Tự khởi động"), icon: "rocket_launch" }, { label: I18n.tr("Phần mềm"), icon: "deployed_code" }, { label: I18n.tr("Firmware"), icon: "memory" }]
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Ngày & giờ" }
            SettingRow {
                icon: "public"; title: I18n.tr("Múi giờ"); description: I18n.tr("Gõ tên thành phố để đổi (cần nhập mật khẩu)")
                // the current zone is shown in the box until you type
                TextBox { id: tzBox; boxWidth: 260; placeholder: TZ.label(SysTime.timezone) }
            }
            // the matches, as rows (a ~400-zone drop-down was too long to use)
            Repeater {
                model: TZ.search(SysTime.zones, tzBox.text, 6)
                SettingRow {
                    required property string modelData
                    Layout.leftMargin: Theme.padding.extraLarge
                    icon: modelData === SysTime.timezone ? "check_circle" : "location_on"
                    title: TZ.label(modelData)
                    Chip { visible: modelData !== SysTime.timezone; text: I18n.tr("Chọn"); icon: "check"; onClicked: { SysTime.setTimezone(modelData); tzBox.text = ""; } }
                }
            }
            // 6.112.2: the zone where the machine is (services/AutoLocation.qml)
            SettingRow {
                icon: "my_location"; title: I18n.tr("Múi giờ theo vị trí")
                description: Config.get("location.auto", false) === true ? (AutoLocation.found?.timezone ? I18n.tr("Vị trí gợi ý: ") + AutoLocation.found.timezone : I18n.tr("Theo vị trí tự động"))
                    : I18n.tr("Cần bật Vị trí tự động (Chung → Thời tiết)")
                Segmented {
                    options: [{ value: "off", label: I18n.tr("Tắt") }, { value: "ask", label: I18n.tr("Hỏi") }, { value: "auto", label: I18n.tr("Tự đổi") }]
                    value: String(Config.get("location.timezone", "ask")); onPicked: v => Config.set("location.timezone", v)
                }
            }
            StyledText {
                visible: tzBox.text.trim() !== "" && TZ.search(SysTime.zones, tzBox.text, 1).length === 0
                Layout.leftMargin: Theme.padding.extraLarge
                text: I18n.tr("Không thấy múi giờ nào khớp")
                color: Theme.colors.m3outline
            }
            SettingRow {
                icon: "system_update"; title: I18n.tr("Kiểm tra bản cập nhật gói"); description: I18n.tr("checkupdates (+ paru/yay cho AUR); chấm nhỏ trên nút điều khiển khi có bản mới")
                StyledSwitch { checked: Updates.enabled; onToggled: Config.set("updates.check", checked) }
            }
            SettingRow {
                enabled: Updates.enabled; opacity: enabled ? 1 : 0.4; icon: "schedule"; title: I18n.tr("Kiểm tra mỗi")
                CfgSlider { from: 1; to: 48; stepSize: 1; suffix: I18n.tr(" giờ"); key: "updates.intervalHours"; def: 6 }
            }
            SettingRow {
                enabled: Updates.enabled; opacity: enabled ? 1 : 0.4; icon: "campaign"; title: I18n.tr("Tin Arch trước khi cập nhật")
                description: I18n.tr("Cùng lần kiểm, tải tin từ archlinux.org; hiện các tin từ lần cập nhật trước (có tin cần làm tay)")
                CfgSwitch { key: "updates.news"; def: true }
            }
            // 6.33.1: the upgrade inside the shell (Phần mềm tab), pacman through pkexec
            SettingRow {
                enabled: Updates.enabled; opacity: enabled ? 1 : 0.4; icon: "terminal"; title: I18n.tr("Cập nhật ngay trong shell")
                description: I18n.tr("Ô Cập nhật chạy pacman qua pkexec, log ở thẻ Phần mềm; tắt thì mở terminal")
                CfgSwitch { key: "updates.inShell"; def: true }
            }
            SettingRow {
                enabled: Updates.enabled && Config.get("updates.inShell", true); opacity: enabled ? 1 : 0.4; icon: "construction"; title: I18n.tr("Cập nhật cả gói AUR trong shell")
                description: I18n.tr("Build không xem PKGBUILD; tắt thì phần AUR làm trong terminal")
                CfgSwitch { key: "updates.aurInShell"; def: false }
            }
            // 6.39: the launcher's package search ("+")
            SettingRow {
                icon: "deployed_code"; title: I18n.tr("Tìm cả gói AUR trong launcher (+)")
                description: I18n.tr("Gửi từ khoá tới aur.archlinux.org; gói AUR cài trong terminal để xem PKGBUILD")
                CfgSwitch { key: "software.searchAur"; def: true }
            }
            SettingRow {
                icon: "usb"; title: I18n.tr("Báo khi cắm ổ USB / thẻ nhớ"); description: I18n.tr("Thông báo có nút Mở; gắn, mở, tháo ổ ở Bảng hệ thống")
                CfgSwitch { key: "drives.notify"; def: true }
            }
            // 6.41: memory pressure (services/MemPressure.qml)
            SettingRow {
                icon: "memory"; title: I18n.tr("Báo khi bộ nhớ căng (PSI)")
                description: MemPressure.missing ? I18n.tr("Kernel không có /proc/pressure/memory")
                    : I18n.tr("Kèm 3 tiến trình dùng nhiều RAM nhất; báo lại sau khi đã dịu và qua 10 phút")
                CfgSwitch { key: "memPressure.warn"; def: true }
            }
            SettingRow {
                enabled: MemPressure.on; opacity: enabled ? 1 : 0.4; icon: "warning"; title: I18n.tr("Cảnh báo khi phải chờ bộ nhớ")
                description: I18n.tr("Phần thời gian có tác vụ chờ bộ nhớ (some avg10)")
                CfgSlider { from: 5; to: 80; stepSize: 1; suffix: " %"; key: "memPressure.warnPct"; def: 20 }
            }
            SettingRow {
                enabled: MemPressure.on; opacity: enabled ? 1 : 0.4; icon: "error"; title: I18n.tr("Nghiêm trọng khi mọi tác vụ phải chờ")
                description: I18n.tr("Phần thời gian mọi tác vụ đều chờ bộ nhớ (full avg10)")
                CfgSlider { from: 1; to: 60; stepSize: 1; suffix: " %"; key: "memPressure.critPct"; def: 10 }
            }
            // 6.98: dashboard → Nhật ký (services/Journal.qml); its level / scope are chosen on the tab
            SettingRow {
                icon: "receipt_long"; title: I18n.tr("Số dòng nhật ký đọc mỗi lần")
                description: I18n.tr("Bảng điều khiển → Nhật ký: các dòng mới nhất khớp bộ lọc")
                CfgSlider { from: 50; to: 1000; stepSize: 50; key: "journal.limit"; def: 300 }
            }
            // 6.37: low disk space (services/DiskWarn.qml)
            SettingRow {
                icon: "hard_drive"; title: I18n.tr("Báo ổ đĩa gần đầy")
                description: I18n.tr("Kiểm / và các thư mục dưới mỗi 10 phút; mục ổ trên module tài nguyên đổi màu")
                CfgSwitch { key: "disks.warn"; def: true }
            }
            SettingRow {
                enabled: DiskWarn.on; opacity: enabled ? 1 : 0.4; icon: "warning"; title: I18n.tr("Ngưỡng cảnh báo")
                CfgSlider { from: 50; to: 99; stepSize: 1; suffix: " %"; key: "disks.warnPct"; def: 90 }
            }
            SettingRow {
                enabled: DiskWarn.on; opacity: enabled ? 1 : 0.4; icon: "error"; title: I18n.tr("Ngưỡng nghiêm trọng")
                CfgSlider { from: 50; to: 100; stepSize: 1; suffix: " %"; key: "disks.critPct"; def: 97 }
            }
            SettingRow {
                enabled: DiskWarn.on; opacity: enabled ? 1 : 0.4; icon: "create_new_folder"; title: I18n.tr("Theo dõi thêm ổ / thư mục")
                Chip {
                    text: I18n.tr("Thêm thư mục"); icon: "create_new_folder"
                    enabled: !FilePicker.busy
                    onClicked: FilePicker.pick({ folder: true, start: "/" }, p => {
                        const list = Config.get("disks.watch", []);
                        if (p && p !== "/" && list.indexOf(p) < 0) Config.set("disks.watch", list.concat([p]));
                    })
                }
            }
            Repeater {
                model: Config.get("disks.watch", [])
                SettingRow {
                    id: watchDir
                    required property string modelData
                    Layout.leftMargin: Theme.padding.extraLarge
                    icon: "folder"; title: modelData
                    description: DiskWarn.disks[modelData] ? I18n.tr("Đã dùng %1%, còn trống %2.").arg(Math.round(DiskWarn.disks[modelData].usage * 100)).arg(D.gb(DiskWarn.disks[modelData].avail)) : ""
                    IconButton { icon: "close"; padding: 4; onClicked: Config.set("disks.watch", L.togglePin(Config.get("disks.watch", []), watchDir.modelData)) }
                }
            }
            SettingRow {
                icon: "sync"; title: I18n.tr("Tự đồng bộ giờ qua Internet (NTP)")
                StyledSwitch { checked: SysTime.ntp; onToggled: SysTime.setNtp(checked) }
            }
            SettingRow {
                icon: "schedule"; title: I18n.tr("Định dạng giờ"); description: I18n.tr("Áp dụng cho mọi đồng hồ (bar, desktop, dashboard)")
                Segmented {
                    options: [{ value: false, label: I18n.tr("24 giờ") }, { value: true, label: I18n.tr("12 giờ") }]
                    value: Theme.hour12
                    onPicked: v => Config.set("time.hour12", v)
                }
            }
            // 6.5: the month calendar's extras (components/MonthCalendar.qml, lib/lunar.js)
            SettingRow {
                icon: "calendar_month"; title: I18n.tr("Âm lịch & ngày lễ trên lịch")
                description: I18n.tr("Ngày âm dưới mỗi ngày, ngày lễ tô màu; Tự động = theo ngôn ngữ giao diện")
                Segmented {
                    options: [{ value: "auto", label: I18n.tr("Tự động") }, { value: "vn", label: I18n.tr("Việt Nam") }, { value: "cn", label: I18n.tr("Trung Quốc") }, { value: "off", label: I18n.tr("Tắt") }]
                    value: Config.get("calendar.region", "auto")
                    onPicked: v => Config.set("calendar.region", v)
                }
            }
            SettingRow {
                icon: "view_week"; title: I18n.tr("Số tuần trên lịch"); description: I18n.tr("Tuần ISO 8601, bắt đầu từ thứ Hai")
                CfgSwitch { key: "calendar.weekNumbers"; def: false }
            }
            // local calendars (.ics folders): events on the dashboard / desktop calendar
            SettingRow {
                icon: "event"; title: I18n.tr("Lịch cục bộ (.ics)")
                description: I18n.tr("Sự kiện hiện trên lịch ở dashboard và desktop; chỉ đọc tệp, không đồng bộ mạng") + " · " + I18n.tr("đã đọc %1 sự kiện").arg(Events.events.length)
                Chip {
                    text: I18n.tr("Thêm thư mục"); icon: "create_new_folder"
                    enabled: !FilePicker.busy
                    onClicked: FilePicker.pick({ folder: true, start: "~" }, p => {
                        const list = Config.get("calendar.paths", []);
                        if (p && list.indexOf(p) < 0) Config.set("calendar.paths", list.concat([p]));
                    })
                }
            }
            SettingRow {
                icon: "notifications_active"; title: I18n.tr("Nhắc trước sự kiện")
                description: I18n.tr("Thông báo trước sự kiện có giờ, kèm nút mở link họp (Meet, Zoom, Teams…); 0 = không nhắc")
                CfgSlider { from: 0; to: 60; stepSize: 5; suffix: I18n.tr(" phút"); key: "calendar.remindMinutes"; def: 10 }
            }
            Repeater {
                model: Config.get("calendar.paths", [])
                SettingRow {
                    id: calDir
                    required property string modelData
                    Layout.leftMargin: Theme.padding.extraLarge
                    icon: "folder"; title: modelData
                    IconButton { icon: "close"; padding: 4; onClicked: Config.set("calendar.paths", L.togglePin(Config.get("calendar.paths", []), calDir.modelData)) }
                }
            }
            // 6.24: remote calendars (.ics URLs), fetched every N hours into the cache (services/Events.qml)
            SettingRow {
                icon: "cloud_sync"; title: I18n.tr("Lịch từ xa (URL .ics)")
                description: I18n.tr("Địa chỉ .ics của Google (địa chỉ bí mật), Outlook, Nextcloud…; chỉ đọc, tải lại định kỳ") + (Events.syncing ? " · " + I18n.tr("đang đồng bộ…") : "")
                TextBox {
                    id: icsUrl
                    boxWidth: 240
                    placeholder: "https://…/calendar.ics"
                    onCommitted: t => {
                        const cur = Config.get("calendar.remote", []), next = R.add(cur, t);
                        if (next.length > cur.length) { Config.set("calendar.remote", next); icsUrl.text = ""; }
                    }
                }
                IconButton { icon: "sync"; padding: 4; enabled: Events.remote.length > 0 && !Events.syncing; onClicked: { Events.syncedAt = 0; Events.sync(); } }
            }
            SettingRow {
                icon: "update"; title: I18n.tr("Tải lại lịch từ xa mỗi")
                CfgSlider { from: 1; to: 24; stepSize: 1; suffix: I18n.tr(" giờ"); key: "calendar.remoteHours"; def: 1 }
            }
            Repeater {
                model: Events.remote
                SettingRow {
                    id: remoteCal
                    required property var modelData
                    readonly property var st: Events.remoteStatus[modelData.key]
                    Layout.leftMargin: Theme.padding.extraLarge
                    icon: "event"; title: modelData.name
                    description: !st ? I18n.tr("Chưa tải")
                        : st.ok ? I18n.tr("Cập nhật lúc %1").arg(Qt.formatTime(new Date(st.at), "hh:mm"))
                        : I18n.tr("Không tải được") + (st.at ? " · " + I18n.tr("dùng bản lúc %1").arg(Qt.formatTime(new Date(st.at), "hh:mm")) : "")
                    Row {
                        spacing: 4
                        Repeater {
                            model: R.PALETTE
                            Rectangle {
                                id: swatch
                                required property string modelData
                                width: 18; height: 18; radius: 9
                                color: modelData
                                border.width: remoteCal.modelData.color === modelData ? 2 : 0
                                border.color: Theme.colors.m3onSurface
                                MouseArea {
                                    anchors.fill: parent
                                    cursorShape: Qt.PointingHandCursor
                                    onClicked: Config.set("calendar.remote", R.recolor(Config.get("calendar.remote", []), remoteCal.modelData.url, swatch.modelData))
                                }
                            }
                        }
                    }
                    IconButton { icon: "close"; padding: 4; onClicked: Config.set("calendar.remote", R.remove(Config.get("calendar.remote", []), remoteCal.modelData.url)) }
                }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Hình khởi động (Plymouth)" }
            StyledText {
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
                text: !BootSplash.available ? I18n.tr("Chưa cài Plymouth.") : I18n.tr("Đang dùng: ") + BootSplash.current + I18n.tr(" · bấm một theme để áp dụng (cần xác thực, dựng lại initramfs).")
            }
            Flow {
                visible: BootSplash.available
                Layout.fillWidth: true
                spacing: 8
                Repeater {
                    model: BootSplash.themes
                    StyledRect {
                        id: bt
                        required property var modelData
                        readonly property bool sel: BootSplash.current === modelData.name
                        width: 200; height: 140
                        radius: Theme.rounding.normal
                        color: sel ? Qt.alpha(Theme.colors.m3primary, 0.14) : Theme.tint(Theme.colors.m3surfaceContainerHighest)
                        border.width: sel ? 2 : 1
                        border.color: sel ? Theme.colors.m3primary : Qt.alpha(Theme.colors.m3outlineVariant, 0.5)
                        // the theme's own animation frames, played (the video theme: full-frame, at its fps)
                        FramePlayer {
                            x: 8; y: 8; width: parent.width - 16; height: 98; radius: 6
                            readonly property bool isVideo: bt.modelData.name === "hoangducdt-video"
                            frames: bt.modelData.frames
                            still: bt.modelData.preview
                            fps: bt.modelData.fps || 24
                            fillMode: isVideo ? Image.PreserveAspectCrop : Image.PreserveAspectFit
                            MaterialIcon { visible: !bt.modelData.preview; anchors.centerIn: parent; icon: bt.modelData.name === "text" || bt.modelData.name === "details" ? "terminal" : "motion_photos_on"; color: Theme.colors.m3primary; font.pixelSize: 30 }
                        }
                        StyledText {
                            anchors.bottom: parent.bottom; anchors.bottomMargin: 8; anchors.horizontalCenter: parent.horizontalCenter
                            text: bt.modelData.name; size: "small"
                            font.weight: bt.sel ? Font.Bold : Font.Normal
                            color: bt.sel ? Theme.colors.m3primary : Theme.colors.m3onSurface
                        }
                        StateLayer { radius: bt.radius; enabled: !BootSplash.busy; onActivated: BootSplash.apply(bt.modelData.name) }
                    }
                }
            }

            // ── video as the boot splash ──
            StyledText { visible: BootSplash.available; text: I18n.tr("Video làm màn khởi động"); font.weight: Font.DemiBold; Layout.topMargin: Theme.spacing.small }
            StyledText {
                visible: BootSplash.available
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
                text: I18n.tr("Cắt đoạn đầu của một video thành khung hình và phát lặp lúc khởi động (Plymouth không phát video trực tiếp). Khung hình nằm trong initramfs: video càng dài/nét thì initramfs càng nặng.")
            }
            ColumnLayout {
                visible: BootSplash.available
                Layout.fillWidth: true
                spacing: Theme.spacing.small
                TilePicker {
                    tileWidth: 200; previewHeight: 100; translate: false
                    value: BootSplash.video.source
                    options: [{ value: "wallpaper", label: I18n.tr("Hình nền hiện tại") }, { value: "file", label: I18n.tr("Tệp video khác") }]
                    preview: VideoClipPreview { path: parent.optValue === "file" ? BootSplash.video.file : Wallpaper.current; width: parent.availWidth; height: parent.availHeight }
                    onPicked: v => BootSplash.setVideo("source", v)
                }
                SettingRow {
                    visible: BootSplash.video.source === "file"
                    icon: "movie"; title: I18n.tr("Tệp video"); description: I18n.tr("mp4, webm, mkv…")
                    PathBox { boxWidth: 320; filters: ["Video | *.mp4 *.webm *.mkv *.mov *.gif"]; text: BootSplash.video.file; placeholder: "~/Videos/boot.mp4"; onCommitted: t => BootSplash.setVideo("file", t.trim().replace(/^~(?=\/|$)/, Paths.home)) }
                }
                SettingRow {
                    icon: "timer"; title: I18n.tr("Độ dài đoạn video"); description: I18n.tr("Lấy từ đầu video")
                    ValueSlider { from: 1; to: 10; stepSize: 1; suffix: " s"; value: BootSplash.video.seconds; onMoved: v => BootSplash.setVideo("seconds", Math.round(v)) }
                }
                SettingRow {
                    icon: "high_quality"; title: I18n.tr("Độ nét")
                    Segmented {
                        options: [{ value: 640, label: I18n.tr("Nhẹ") + " 640" }, { value: 960, label: I18n.tr("Vừa") + " 960" }, { value: 1280, label: I18n.tr("Nét") + " 1280" }]
                        value: BootSplash.video.width
                        onPicked: v => BootSplash.setVideo("width", v)
                    }
                }
                SettingRow {
                    icon: "slow_motion_video"; title: I18n.tr("Số khung hình mỗi giây")
                    Segmented {
                        options: [{ value: 15, label: "15" }, { value: 20, label: "20" }, { value: 30, label: "30" }]
                        value: BootSplash.video.fps
                        onPicked: v => BootSplash.setVideo("fps", v)
                    }
                }
                SettingRow {
                    icon: "repeat"; title: I18n.tr("Phát lặp lại"); description: I18n.tr("Tắt: phát một lần rồi dừng ở khung cuối")
                    StyledSwitch { checked: BootSplash.video.loop; onToggled: BootSplash.setVideo("loop", checked) }
                }
                // what the splash will look like: the built frames at their fps, else the source video
                Item {
                    Layout.preferredWidth: Math.min(480, page.width)
                    Layout.preferredHeight: Layout.preferredWidth * 9 / 16
                    FramePlayer {
                        anchors.fill: parent
                        radius: Theme.rounding.normal
                        visible: BootSplash.builtCurrent
                        frames: BootSplash.builtFrames
                        fps: BootSplash.video.fps
                        loop: BootSplash.video.loop
                        fillMode: Image.PreserveAspectCrop
                    }
                    VideoClipPreview {
                        anchors.fill: parent
                        radius: Theme.rounding.normal
                        visible: !BootSplash.builtCurrent
                        path: BootSplash.videoSource
                    }
                    StyledText {
                        anchors.left: parent.left; anchors.bottom: parent.bottom; anchors.margins: 8
                        text: BootSplash.builtCurrent ? I18n.tr("Khung hình đã dựng · ") + BootSplash.builtFrames.length + " · " + BootSplash.builtMB + " MB"
                            : I18n.tr("Video gốc · ước tính ~") + P.estimateMB(BootSplash.video) + I18n.tr(" MB khi dựng")
                        size: "small"; color: "white"
                        style: Text.Outline; styleColor: "#80000000"
                    }
                }
                RowLayout {
                    spacing: Theme.spacing.small
                    Chip { text: I18n.tr("Dựng thử"); icon: "movie_edit"; enabled: !BootSplash.busy && BootSplash.videoUsable; onClicked: BootSplash.build() }
                    Chip { text: I18n.tr("Áp dụng video"); icon: "check"; enabled: !BootSplash.busy && BootSplash.videoUsable && !BootSplash.tooBig; onClicked: BootSplash.applyVideo() }
                }
                StyledText {
                    visible: BootSplash.tooBig
                    Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3error
                    text: I18n.tr("Quá nặng cho initramfs (trên ") + P.MAX_MB + I18n.tr(" MB) — giảm độ dài, độ nét hoặc số khung hình")
                }
            }
            StyledText { visible: BootSplash.message !== ""; Layout.fillWidth: true; wrapMode: Text.Wrap; text: BootSplash.message; size: "small"; color: BootSplash.messageOk ? Theme.colors.m3primary : Theme.colors.m3error }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Ứng dụng khởi động cùng máy" }
            StyledText {
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
                text: I18n.tr("Một danh sách cho cả hai nguồn: niri (~/.config/niri/") + NiriCfg.files.autostart + I18n.tr(", dotfiles — tắt = comment dòng đó, có sao lưu) và mục tự khởi động của hệ thống (XDG). Ứng dụng thêm mới được đưa vào niri.")
            }
            // niri spawn-at-startup / spawn-sh-at-startup
            Repeater {
                model: NA.entries(NiriCfg.text("autostart"))
                SettingRow {
                    required property var modelData
                    readonly property var app: Apps.lookup(modelData.cmd.split(" ")[0])
                    icon: app ? "rocket_launch" : "terminal"
                    title: app ? app.name : (modelData.cmd.length > 60 ? modelData.cmd.slice(0, 60) + "…" : modelData.cmd)
                    description: "niri · " + (modelData.cmd.length > 90 ? modelData.cmd.slice(0, 90) + "…" : modelData.cmd)
                    IconButton {
                        icon: "delete"; padding: 4
                        // 6.76: Undo puts the line back where it was
                        onClicked: {
                            const l = modelData.line, cmd = modelData.cmd ?? "";
                            let raw = null;
                            NiriCfg.edit("autostart", t => { const n = NA.remove(t, l); raw = n !== t ? (Un.cutLine(t, l)?.line ?? null) : null; return n; });
                            Undo.push(I18n.tr("Đã xoá lệnh khởi động %1").arg(cmd), () => { if (raw !== null) NiriCfg.edit("autostart", t => Un.putLine(t, l, raw)); });
                        }
                    }
                    StyledSwitch { checked: modelData.enabled; onToggled: { const l = modelData.line, on = checked; NiriCfg.edit("autostart", t => NA.setEnabled(t, l, on)); } }
                }
            }
            StyledText { visible: NiriCfg.message !== ""; Layout.fillWidth: true; wrapMode: Text.Wrap; text: NiriCfg.message; size: "small"; color: NiriCfg.messageOk ? Theme.colors.m3primary : Theme.colors.m3error }
            // XDG autostart (~/.config/autostart, /etc/xdg/autostart)
            Repeater {
                model: SysTime.autostart
                SettingRow {
                    required property var modelData
                    icon: modelData.source === "user" ? "rocket_launch" : "settings_applications"
                    title: modelData.name
                    description: (modelData.source === "system" ? I18n.tr("Hệ thống · ") : "") + modelData.exec
                    IconButton { visible: modelData.source === "user"; icon: "delete"; padding: 4; onClicked: SysTime.asCmd(["remove", modelData.id]) }
                    StyledSwitch { checked: modelData.enabled; onToggled: SysTime.asCmd(["set", modelData.id, checked ? "1" : "0"]) }
                }
            }
            AppPicker {
                Layout.fillWidth: true
                Layout.topMargin: Theme.spacing.small
                title: I18n.tr("Thêm ứng dụng")
                placeholder: I18n.tr("Chọn ứng dụng để khởi động cùng máy, hoặc gõ lệnh rồi Enter")
                includeRunning: false
                maxListHeight: 240
                onPicked: id => {
                    const e = Apps.lookup(id);
                    const c = e ? (L.shellJoin(e.command ?? []) || e.id) : id;
                    if (c) NiriCfg.edit("autostart", t => NA.add(t, c));
                }
            }

            // 6.78: network / cloud drives (mounted from the system panel)
            SectionTitle { text: "Ổ mạng & đám mây" }
            StyledText {
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
                text: I18n.tr("smb://, sftp://, ftp://, dav(s):// gắn qua gio (mật khẩu lấy từ keyring: mở một lần trong trình quản lý tệp để lưu); remote của rclone gắn vào ~/Cloud/<tên>. Gắn / ngắt trong bảng hệ thống.")
            }
            Repeater {
                model: NetDrives.list
                SettingRow {
                    required property var modelData
                    icon: modelData.url.indexOf("rclone:") === 0 ? "cloud" : "lan"
                    title: modelData.name
                    description: modelData.url
                    IconButton {
                        icon: "delete"; padding: 4
                        onClicked: {
                            const d = modelData, i = NetDrives.list.findIndex(x => x.url === d.url);
                            NetDrives.remove(d.url);
                            Undo.push(I18n.tr("Đã xoá ổ %1").arg(d.name), () => Config.set("netdrives", Un.putBack(NetDrives.list, d, i, x => x.url)));
                        }
                    }
                }
            }
            SettingRow {
                icon: "add"; title: I18n.tr("Thêm ổ"); description: I18n.tr("Tên (tuỳ chọn) và địa chỉ, vd smb://nas/chung · sftp://tôi@máy/thư-mục · rclone:onedrive:")
                TextBox { id: ndName; boxWidth: 120; placeholder: I18n.tr("Tên") }
                TextBox { id: ndUrl; boxWidth: 240; placeholder: "smb://… · rclone:…"; onCommitted: ndAdd.clicked() }
                Chip { id: ndAdd; text: I18n.tr("Thêm"); icon: "add"; onClicked: { if (NetDrives.add(ndName.text, ndUrl.text)) { ndName.text = ""; ndUrl.text = ""; } } }
            }
            Flow {
                visible: NetDrives.remotes.some(r => !NetDrives.list.some(d => d.url === "rclone:" + r + ":"))
                Layout.fillWidth: true
                spacing: Theme.spacing.small
                StyledText { text: I18n.tr("Remote rclone:"); size: "small"; color: Theme.colors.m3onSurfaceVariant; height: 32 }
                Repeater {
                    model: NetDrives.remotes.filter(r => !NetDrives.list.some(d => d.url === "rclone:" + r + ":"))
                    Chip { required property string modelData; text: modelData; icon: "add"; onClicked: NetDrives.add(modelData, "rclone:" + modelData + ":") }
                }
            }

            // ── 6.157.3: OneDrive — only when the client is installed (lib/onedrive.js, services/OneDrive.qml) ──
            SectionTitle { text: "Đồng bộ OneDrive"; visible: OneDrive.installed }
            SettingRow {
                visible: OneDrive.installed
                icon: "account_circle"; title: I18n.tr("Tài khoản OneDrive")
                description: OneDrive.signedIn ? I18n.tr("Đã đăng nhập") : I18n.tr("Chưa đăng nhập — mở OneDriveGUI rồi bấm Login (đăng nhập Microsoft trong trình duyệt)")
                Chip { visible: OneDrive.hasGui; text: OneDrive.signedIn ? I18n.tr("Mở OneDriveGUI") : I18n.tr("Đăng nhập"); icon: "open_in_new"; selected: !OneDrive.signedIn; onClicked: OneDrive.openGui() }
            }
            SettingRow {
                visible: OneDrive.installed
                icon: "sync"; title: I18n.tr("Đồng bộ thư mục")
                description: (OneDrive.syncing ? I18n.tr("Đang chạy") : I18n.tr("Không chạy")) + " · " + OneDrive.dir + " · "
                    + I18n.tr("kiểm tra mỗi %1").arg(OneDrive.every.n + " " + (OneDrive.every.unit === "h" ? I18n.tr("giờ") : OneDrive.every.unit === "min" ? I18n.tr("phút") : I18n.tr("giây")))
                Chip { text: I18n.tr("Mở thư mục"); icon: "folder_open"; onClicked: Qt.openUrlExternally("file://" + OneDrive.dir) }
            }
            SettingRow {
                visible: OneDrive.installed
                icon: "folder_special"; title: I18n.tr("Thư mục luôn có trên máy")
                description: (OneDrive.kept.length ? OneDrive.kept.join(" · ") : I18n.tr("Toàn bộ OneDrive"))
                    + I18n.tr(" — đổi trong OneDriveGUI (đổi xong client đồng bộ lại từ đầu)")
                Chip { visible: OneDrive.hasGui; text: I18n.tr("Đổi"); icon: "edit"; onClicked: OneDrive.openGui() }
            }
            SettingRow {
                visible: OneDrive.installed
                icon: "cloud"; title: I18n.tr("Ổ OneDrive (rclone)")
                description: OneDrive.error || (!OneDrive.mountUnit ? I18n.tr("Chưa thiết lập — Cài đặt → Giới thiệu → Việc còn lại → Gắn ổ OneDrive")
                    : OneDrive.mountActive ? I18n.tr("Đã gắn") + (OneDrive.mountAt ? ": " + OneDrive.mountAt : "") : I18n.tr("Chưa gắn"))
                Chip { visible: OneDrive.mountAt !== ""; text: I18n.tr("Mở"); icon: "folder_open"; onClicked: Qt.openUrlExternally("file://" + OneDrive.mountAt) }
                StyledSwitch { visible: OneDrive.mountUnit; checked: OneDrive.mountActive; enabled: !OneDrive.busy; onToggled: OneDrive.mount(checked ? "start" : "stop") }
            }
            SettingRow {
                visible: OneDrive.installed && OneDrive.mountUnit
                icon: "power_settings_new"; title: I18n.tr("Gắn ổ OneDrive khi đăng nhập")
                StyledSwitch { checked: OneDrive.mountEnabled; enabled: !OneDrive.busy; onToggled: OneDrive.mount(checked ? "enable" : "disable") }
            }

            // niri's other options, visually (environment, screenshots, cursor hiding, blur, overview…)
            NiriOptsPage { Layout.fillWidth: true; fileKey: "misc"; title: I18n.tr("Cấu hình niri: khác"); intro: I18n.tr("Biến môi trường, ảnh chụp, ẩn con trỏ, làm mờ, tổng quan, clipboard.") }
            StyledText { text: I18n.tr("Mọi dòng của file (nâng cao)"); font.weight: Font.DemiBold; Layout.topMargin: Theme.spacing.small }
            NiriTree { file: "misc"; root: [] }
        }
        // 6.33: installed software, Flatpak updates with a live log
        SoftwareSection { Layout.fillWidth: true }
        // 6.108: firmware updates through fwupd
        FirmwareSection { Layout.fillWidth: true }
    }
}
