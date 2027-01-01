import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Bluetooth
import Quickshell.Services.Pipewire
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/sysinfo.js" as Si
import "../../lib/opener.js" as Open
import "../../lib/edgeshape.js" as Edge
import "../../lib/caffeine.js" as Caf
import "../../lib/notifs.js" as Nf
import "../../lib/qstiles.js" as Qs

DrawerWindow {
    id: win
    readonly property var tiles: ({ wifi: tile_wifi, bluetooth: tile_bluetooth, airplane: tile_airplane, vpn: tile_vpn, wol: tile_wol, a11y: tile_a11y, hotspot: tile_hotspot, nightlight: tile_nightlight, dnd: tile_dnd, caffeine: tile_caffeine, game: tile_game, couch: tile_couch, focus: tile_focus, power: tile_power, theme: tile_theme, updates: tile_updates, colorpick: tile_colorpick, magnifier: tile_magnifier, record: tile_record, recpause: tile_recpause, recdiscard: tile_recdiscard, region: tile_region, replay: tile_replay, location: tile_location, remote: tile_remote, rotation: tile_rotation, mirror: tile_mirror, osk: tile_osk, printers: tile_printers })
    readonly property var place: Theme.panelPlaceFor(screen ? screen.name : "", "end", false)

    open: ShellState.openPanel === "syspanel"
    property string page: "main"
    readonly property var pages: ["main", "notifs", "recordings", "hotspot", "a11y", "printers"]
    Binding { target: Printers; property: "watching"; value: win.open && (win.page === "printers" || win.page === "main") }
    readonly property bool hotspotPage: open && page === "hotspot"
    onHotspotPageChanged: if (hotspotPage) Hotspot.load(); else Hotspot.forget()
    Timer { interval: 5000; repeat: true; running: win.hotspotPage && Hotspot.active; onTriggered: Hotspot.load() }
    function close(): void { ShellState.close(); }
    SystemClock { id: today; precision: SystemClock.Minutes; enabled: win.open }

    onOpenChanged: if (open) {
        if (ShellState.syspanelPage === "audio") { Qt.callLater(() => ShellState.openNetwork("audio")); return; }
        const p = ShellState.syspanelPage || "main";
        if (!win.pages.includes(p)) console.warn("system panel: no page \"" + p + "\" (" + win.pages.join(", ") + ", audio)");
        page = win.pages.includes(p) ? p : "main";
        Updates.check(true);
        Inhibitors.refresh();
        KdeConnect.refresh();
        Airplane.refresh();
        Sounds.play("swoosh");
    }

    layerNamespace: "sell-syspanel"
    panelCard: card

    MouseArea {
        anchors.fill: parent
        onClicked: win.close()
    }
    Shortcut {
        sequence: "Escape"
        onActivated: win.close()
    }

    EdgePanel {
        id: card
        readonly property var fill: Edge.fillPlace(win.place, content.implicitHeight + Theme.padding.large * 2, height - 40, 24)
        edges: fill.edges
        from: fill.from
        open: win.open
        padding: 0
        panelWidth: 420
        panelHeight: fill.full ? height : fill.height


        Flickable {
            id: sysFlick
            SmoothWheel { view: sysFlick }
            anchors.fill: parent
            anchors.margins: Theme.padding.large
            contentHeight: content.implicitHeight
            boundsBehavior: Flickable.StopAtBounds
            clip: true

            ColumnLayout {
                id: content
                width: parent.width
                spacing: Theme.spacing.large

                RowLayout {
                    Layout.fillWidth: true
                    visible: win.page === "main" || win.page === "notifs"
                    spacing: Theme.spacing.normal

                    Avatar { size: 44 }
                    ColumnLayout {
                        spacing: 0
                        StyledText { text: Paths.displayName; font.weight: Font.DemiBold; size: "larger" }
                        StyledText { text: Theme.fmtDate(today.date, "dddd, dd/MM/yyyy"); size: "small"; color: Theme.colors.m3onSurfaceVariant }
                    }
                    Item { Layout.fillWidth: true }
                    IconButton { icon: "screenshot_region"; padding: 6; onClicked: Screenshot.later("region") }
                    IconButton { icon: "settings"; padding: 6; onClicked: { win.close(); ShellState.settingsOpen = true; } }
                    IconButton { icon: "power_settings_new"; tooltip: I18n.tr("Tắt máy, khởi động lại, ngủ…"); type: "tonal"; padding: 6; onClicked: ShellState.toggle("session", "") }
                }

                RowLayout {
                    visible: win.page === "main" || win.page === "notifs"
                    Layout.fillWidth: true
                    spacing: Theme.spacing.small
                    Chip { text: I18n.tr("Thông báo"); icon: "notifications"; badge: Notifs.history.length; selected: win.page === "notifs"; onClicked: win.page = "notifs" }
                    Chip { text: I18n.tr("Hệ thống"); icon: "tune"; selected: win.page === "main"; onClicked: win.page = "main" }
                    Item { Layout.fillWidth: true }
                }

                RowLayout {
                    visible: win.page === "recordings" || win.page === "hotspot" || win.page === "a11y" || win.page === "printers"
                    IconButton { icon: "arrow_back"; padding: 6; onClicked: win.page = "main" }
                    StyledText { text: I18n.tr("Quay lại"); color: Theme.colors.m3onSurfaceVariant }
                }

                ColumnLayout {
                    Layout.fillWidth: true
                    visible: win.page === "main" && Brightness.displays.length > 0
                    spacing: Theme.spacing.small
                    Repeater {
                        model: Brightness.displays
                        SliderRow {
                            required property var modelData
                            Layout.fillWidth: true
                            icon: "brightness_6"
                            label: modelData.model || modelData.output
                            value: Math.max(0, Brightness.get(modelData.output)) / 100
                            onMoved: v => Brightness.set(modelData.output, v * 100, true)
                        }
                    }
                }

                StyledRect {
                    Layout.fillWidth: true
                    visible: win.page === "main" && Battery.present
                    implicitHeight: batRow.implicitHeight + Theme.padding.normal * 2
                    radius: Theme.rounding.normal
                    color: Theme.colors.m3surfaceContainerHigh
                    RowLayout {
                        id: batRow
                        anchors.left: parent.left; anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter
                        anchors.leftMargin: Theme.padding.normal
                        anchors.rightMargin: Theme.padding.normal
                        spacing: Theme.spacing.small
                        MaterialIcon { icon: Battery.icon; font.pixelSize: 22; color: Battery.charging || Battery.level > 0.15 ? Theme.colors.m3primary : Theme.colors.m3error }
                        ColumnLayout {
                            Layout.fillWidth: true
                            spacing: 0
                            StyledText {
                                Layout.fillWidth: true; elide: Text.ElideRight
                                text: I18n.tr("Pin") + " " + Math.round(Battery.level * 100) + "%"
                                    + (Battery.timeLeft ? " · " + (Battery.charging ? I18n.tr("đầy sau %1") : I18n.tr("còn %1")).arg(Battery.timeLeft) : Battery.charging ? " · " + I18n.tr("đang sạc") : "")
                            }
                            StyledText { Layout.fillWidth: true; visible: text !== ""; text: Battery.healthText; size: "small"; color: Theme.colors.m3onSurfaceVariant; wrapMode: Text.Wrap }
                        }
                    }
                }

                Flow {
                    Layout.fillWidth: true
                    visible: win.page === "main" && Battery.peripherals.length > 0
                    spacing: Theme.spacing.small
                    Repeater {
                        model: Battery.peripherals
                        StyledRect {
                            required property var modelData
                            implicitWidth: pr.implicitWidth + Theme.padding.large * 2
                            implicitHeight: 32
                            radius: Theme.rounding.full
                            color: modelData.level <= 0.15 ? Qt.alpha(Theme.colors.m3error, 0.25) : Theme.colors.m3surfaceContainerHigh
                            Row {
                                id: pr
                                anchors.centerIn: parent
                                spacing: Theme.spacing.small
                                MaterialIcon { icon: parent.parent.modelData.icon; font.pixelSize: 18; color: Theme.colors.m3onSurface; anchors.verticalCenter: parent.verticalCenter }
                                StyledText { text: parent.parent.modelData.name + "  " + Math.round(parent.parent.modelData.level * 100) + "%"; size: "small"; color: Theme.colors.m3onSurface; anchors.verticalCenter: parent.verticalCenter }
                            }
                        }
                    }
                }

                ColumnLayout {
                    Layout.fillWidth: true
                    visible: win.page === "main" && Drives.volumes.length > 0
                    spacing: 2
                    Repeater {
                        model: Drives.volumes
                        StyledRect {
                            id: drv
                            required property var modelData
                            readonly property bool working: Drives.busy === modelData.path || Drives.busy === modelData.disk
                            Layout.fillWidth: true
                            implicitHeight: 48
                            radius: Theme.rounding.normal
                            color: Theme.colors.m3surfaceContainerHigh
                            RowLayout {
                                anchors.fill: parent
                                anchors.leftMargin: Theme.padding.normal
                                anchors.rightMargin: Theme.padding.small
                                spacing: Theme.spacing.small
                                MaterialIcon { icon: drv.modelData.disk.indexOf("/dev/mmcblk") === 0 ? "sd_card" : "usb"; font.pixelSize: 20; color: Theme.colors.m3primary }
                                ColumnLayout {
                                    Layout.fillWidth: true
                                    spacing: 0
                                    StyledText { Layout.fillWidth: true; text: drv.modelData.name; elide: Text.ElideRight }
                                    StyledText {
                                        Layout.fillWidth: true
                                        text: drv.working ? I18n.tr("Đang xử lý…")
                                              : Si.formatBytes(drv.modelData.size) + " · " + drv.modelData.fstype + " · " + (drv.modelData.mount || I18n.tr("chưa gắn"))
                                        size: "small"; color: Theme.colors.m3onSurfaceVariant; elide: Text.ElideMiddle
                                    }
                                }
                                IconButton { icon: "folder_open"; padding: 6; disabled: drv.working; onClicked: { win.close(); Drives.open(drv.modelData); } }
                                IconButton { visible: !!drv.modelData.mount; icon: "link_off"; padding: 6; disabled: drv.working; onClicked: Drives.unmount(drv.modelData) }
                                IconButton { icon: "eject"; padding: 6; disabled: drv.working; onClicked: Drives.eject(drv.modelData) }
                            }
                        }
                    }
                    StyledText {
                        Layout.fillWidth: true
                        visible: Drives.error !== ""
                        text: Drives.error
                        size: "small"; color: Theme.colors.m3error; wrapMode: Text.Wrap
                    }
                }

                NetDriveList {
                    Layout.fillWidth: true
                    visible: win.page === "main" && NetDrives.list.length > 0
                    onOpened: win.close()
                }

                InhibitorList {
                    Layout.fillWidth: true
                    visible: win.page === "main" && Inhibitors.list.length > 0
                }

                PhoneList {
                    Layout.fillWidth: true
                    visible: win.page === "main" && KdeConnect.devices.length > 0
                }

                GridLayout {
                    Layout.fillWidth: true
                    visible: win.page === "main"
                    columns: 2
                    columnSpacing: Theme.spacing.small
                    rowSpacing: Theme.spacing.small

                    Repeater {
                        model: Qs.order(Config.get("syspanel.tiles", ({})), Qs.TILES.map(t => t.id))
                        Loader {
                            required property string modelData
                            Layout.fillWidth: true
                            sourceComponent: win.tiles[modelData] ?? null
                            visible: !!item && item.avail
                        }
                    }
                    Component {
                        id: tile_wifi
                        QuickToggle {
                            icon: Network.kind === "ethernet" ? "lan" : "wifi"
                            label: Network.kind === "ethernet" ? I18n.tr("Mạng dây") : "Wi-Fi"
                            sublabel: Network.connected ? Network.ssid : (Network.wifiEnabled ? I18n.tr("Chưa kết nối") : I18n.tr("Tắt"))
                            checked: Network.kind === "ethernet" ? true : Network.wifiEnabled
                            hasDetails: true
                            onToggled: Network.kind === "ethernet" ? ShellState.openNetwork("wifi") : Network.setWifi(!Network.wifiEnabled)
                            onDetails: { win.close(); ShellState.openNetwork("wifi"); }
                        }
                    }
                    Component {
                        id: tile_bluetooth
                        QuickToggle {
                            readonly property var adapter: Bluetooth.defaultAdapter
                            icon: "bluetooth"
                            label: I18n.tr("Bluetooth")
                            sublabel: { const n = Bluetooth.devices.values.filter(d => d.connected); return n.length ? n[0].name : (adapter?.enabled ? I18n.tr("Bật") : I18n.tr("Tắt")); }
                            checked: adapter?.enabled ?? false
                            hasDetails: true
                            onToggled: if (adapter) adapter.enabled = !adapter.enabled
                            onDetails: { win.close(); ShellState.openNetwork("bluetooth"); }
                        }
                    }
                    Component {
                        id: tile_airplane
                        QuickToggle {
                            avail: Airplane.available
                            icon: "flight"
                            label: I18n.tr("Chế độ máy bay")
                            sublabel: Airplane.state.hard > 0 ? I18n.tr("Bị khoá bằng công tắc") : Airplane.active ? I18n.tr("Bật — tắt mọi sóng") : I18n.tr("Tắt")
                            checked: Airplane.active
                            onToggled: Airplane.toggle()
                        }
                    }
                    Component {
                        id: tile_vpn
                        QuickToggle {
                            avail: Network.vpns.length > 0
                            icon: "vpn_lock"
                            label: "VPN"
                            sublabel: Network.vpnBusy ? I18n.tr("Đang kết nối…") : Network.vpnError ? Network.vpnError : Network.activeVpn ? Network.activeVpn.name : I18n.tr("Tắt")
                            checked: !!Network.activeVpn
                            onToggled: Network.toggleVpn()
                        }
                    }
                    Component {
                        id: tile_wol
                        QuickToggle {
                            avail: Wol.machines.length > 0
                            icon: "settings_power"
                            label: "Wake-on-LAN"
                            sublabel: !Wol.current ? "" : Wol.sentTo === Wol.current.name
                                ? (Wol.failed ? I18n.tr("Không gửi được (cần socat)") : I18n.tr("Đã gửi tới %1").arg(Wol.current.name))
                                : Wol.current.name
                            checked: Wol.sentTo !== "" && !Wol.failed
                            hasDetails: Wol.machines.length > 1
                            detailsIcon: "swap_horiz"
                            detailsTooltip: I18n.tr("Máy khác")
                            onToggled: Wol.wake(Wol.current)
                            onDetails: Wol.next()
                        }
                    }
                    Component {
                        id: tile_location
                        QuickToggle {
                            avail: Location.available
                            icon: Location.enabled ? "location_on" : "location_off"
                            label: I18n.tr("Định vị")
                            sublabel: Location.enabled ? I18n.tr("Ứng dụng được hỏi vị trí") : I18n.tr("Tắt")
                            checked: Location.enabled
                            onToggled: Location.toggle()
                        }
                    }
                    Component {
                        id: tile_remote
                        QuickToggle {
                            avail: RemoteDesktop.available
                            icon: "screen_share"
                            label: I18n.tr("Màn hình từ xa")
                            sublabel: RemoteDesktop.error === "noauth" ? I18n.tr("Cần mật khẩu trong cấu hình wayvnc")
                                    : RemoteDesktop.error === "exit" ? I18n.tr("Không chạy được wayvnc")
                                    : RemoteDesktop.running ? "VNC " + RemoteDesktop.where : I18n.tr("Tắt")
                            checked: RemoteDesktop.running
                            onToggled: RemoteDesktop.toggle()
                        }
                    }
                    Component {
                        id: tile_rotation
                        QuickToggle {
                            avail: AutoRotate.available
                            icon: AutoRotate.locked ? "screen_lock_rotation" : "screen_rotation"
                            label: I18n.tr("Khoá xoay")
                            sublabel: AutoRotate.locked ? I18n.tr("Giữ hướng hiện tại") : I18n.tr("Tự xoay theo cảm biến")
                            checked: AutoRotate.locked
                            onToggled: AutoRotate.toggleLock()
                        }
                    }
                    Component {
                        id: tile_mirror
                        QuickToggle {
                            icon: "cast"
                            label: I18n.tr("Trình chiếu")
                            sublabel: ScreenMirror.running ? ScreenMirror.from + " → " + ScreenMirror.to : !ScreenMirror.available ? I18n.tr("Cần wl-mirror") : ScreenMirror.possible ? I18n.tr("Tắt") : I18n.tr("Cần hai màn")
                            checked: ScreenMirror.running
                            onToggled: ScreenMirror.toggle()
                        }
                    }
                    Component {
                        id: tile_osk
                        QuickToggle {
                            icon: "keyboard"
                            label: I18n.tr("Bàn phím ảo")
                            sublabel: !Osk.available ? I18n.tr("Cần wtype") : Osk.open ? I18n.tr("Bật") : I18n.tr("Tắt")
                            checked: Osk.open
                            onToggled: Osk.toggle()
                        }
                    }
                    Component {
                        id: tile_a11y
                        QuickToggle {
                            icon: "accessibility_new"
                            label: I18n.tr("Trợ năng")
                            sublabel: A11y.on.length === 0 ? I18n.tr("Tắt") : A11y.on.map(k => k === "large" ? I18n.tr("Chữ lớn") : k === "contrast" ? I18n.tr("Tương phản cao") : k === "orca" ? "Orca" : I18n.tr("Giảm chuyển động")).join(", ")
                            checked: A11y.on.length > 0
                            hasDetails: true
                            onToggled: A11y.setLarge(!A11y.largeText)
                            onDetails: win.page = "a11y"
                        }
                    }
                    Component {
                        id: tile_hotspot
                        QuickToggle {
                            avail: Hotspot.available
                            icon: "wifi_tethering"
                            label: I18n.tr("Điểm phát Wi-Fi")
                            sublabel: Hotspot.busy ? I18n.tr("Đang xử lý…") : Hotspot.error ? Hotspot.error : Hotspot.active ? I18n.tr("Đang phát") : I18n.tr("Tắt")
                            checked: Hotspot.active
                            hasDetails: true
                            onToggled: Hotspot.toggle()
                            onDetails: win.page = "hotspot"
                        }
                    }
                    Component {
                        id: tile_printers
                        QuickToggle {
                            avail: Printers.available
                            icon: "print"
                            label: I18n.tr("Máy in")
                            sublabel: Printers.jobs.length ? I18n.tr("%1 lệnh in").arg(Printers.jobs.length)
                                    : (Printers.printers.find(p => p.isDefault)?.name ?? (Printers.printers.length ? Printers.printers[0].name : I18n.tr("Chưa có máy in")))
                            checked: Printers.jobs.length > 0
                            hasDetails: true
                            onToggled: win.page = "printers"
                            onDetails: win.page = "printers"
                        }
                    }
                    Component {
                        id: tile_nightlight
                        QuickToggle {
                            icon: "nightlight"
                            label: I18n.tr("Ánh sáng đêm")
                            sublabel: NightLight.enabled ? (NightLight.mode === "always" ? I18n.tr("Luôn bật") : I18n.tr("Theo lịch")) : I18n.tr("Tắt")
                            checked: NightLight.enabled
                            onToggled: NightLight.toggle()
                        }
                    }
                    Component {
                        id: tile_dnd
                        QuickToggle {
                            icon: "do_not_disturb_on"
                            label: I18n.tr("Không làm phiền")
                            sublabel: Notifs.dnd && Notifs.dndLeft > 0 ? (Notifs.dndChoice === "morning" ? I18n.tr("Tới ") + Qt.formatTime(new Date(Notifs.dndUntil), "HH:mm") : I18n.tr("Còn ") + Caf.label(Notifs.dndLeft)) : !Notifs.dnd && Notifs.autoDnd ? I18n.tr("Đang tự im") : ""
                            checked: Notifs.dnd
                            onToggled: Notifs.toggleDnd("panel")
                            hasDetails: true
                            detailsIcon: "timer"
                            detailsTooltip: I18n.tr("Không làm phiền trong một khoảng")
                            onDetails: Notifs.setDndFor(Nf.dndNext(Notifs.dnd && Notifs.dndUntil > 0 ? (Notifs.dndChoice === "morning" ? "morning" : parseInt(Notifs.dndChoice)) : ""), "panel")
                        }
                    }
                    Component {
                        id: tile_caffeine
                        QuickToggle {
                            icon: "coffee"
                            label: I18n.tr("Giữ màn hình sáng")
                            sublabel: Idle.caffeine ? (Idle.caffeineLeft > 0 ? I18n.tr("Còn ") + Caf.label(Idle.caffeineLeft) : I18n.tr("Tới khi tắt"))
                                : Idle.autoCaffeine ? I18n.tr("Theo ứng dụng đang mở") : ""
                            checked: Idle.keptOn
                            onToggled: Idle.setCaffeine(!Idle.caffeine, 0)
                            hasDetails: true
                            detailsIcon: "timer"
                            detailsTooltip: I18n.tr("Giữ sáng trong một khoảng")
                            onDetails: {
                                const d = Caf.DURATIONS, cur = Idle.caffeine && Idle.caffeineUntil > 0 ? Idle.caffeineLeft : 0;
                                const next = d.find(m => m > cur) ?? 0;
                                Idle.setCaffeine(true, next);
                            }
                        }
                    }
                    Component {
                        id: tile_game
                        QuickToggle {
                            icon: "sports_esports"
                            label: I18n.tr("Chơi game")
                            sublabel: GameMode.active ? I18n.tr("Im lặng, hiệu năng, tắt hiệu ứng") : I18n.tr("Tắt")
                            checked: GameMode.active
                            onToggled: GameMode.toggle()
                        }
                    }
                    Component {
                        id: tile_focus
                        QuickToggle {
                            icon: "center_focus_strong"
                            label: I18n.tr("Tập trung")
                            sublabel: Focus.active ? I18n.tr("Im lặng, ẩn bar/dock, Pomodoro") : I18n.tr("Tắt")
                            checked: Focus.active
                            onToggled: Focus.toggle()
                        }
                    }
                    Component {
                        id: tile_power
                        QuickToggle {
                            avail: PowerProfile.available
                            icon: PowerProfile.icon(PowerProfile.current)
                            label: I18n.tr("Năng lượng")
                            sublabel: PowerProfile.label(PowerProfile.current)
                            checked: PowerProfile.current !== "balanced"
                            onToggled: PowerProfile.cycle()
                        }
                    }
                    Component {
                        id: tile_theme
                        QuickToggle {
                            icon: Theme.light ? "light_mode" : "dark_mode"
                            label: Theme.light ? I18n.tr("Chế độ sáng") : I18n.tr("Chế độ tối")
                            checked: !Theme.light
                            onToggled: Config.set("appearance.mode", Theme.light ? "dark" : "light")
                        }
                    }
                    Component {
                        id: tile_updates
                        QuickToggle {
                            avail: Updates.enabled
                            icon: "system_update"
                            label: I18n.tr("Cập nhật")
                            sublabel: Updates.checking ? I18n.tr("Đang kiểm…") : Updates.failed ? I18n.tr("Không kiểm được") : Updates.count ? I18n.tr("%1 gói").replace("%1", Updates.count) + (Updates.news.length ? I18n.tr(" · %1 tin").replace("%1", Updates.news.length) : "") : I18n.tr("Đã mới nhất")
                            checked: Updates.count > 0
                            onToggled: {
                                if (Updates.count === 0) { Updates.lastCheck = 0; Updates.check(false); return; }
                                win.close();
                                if (Config.get("updates.inShell", true)) {
                                    Software.upgradeSystem();
                                    ShellState.settingsPage = "Phần mềm & cập nhật › Cập nhật hệ thống"; ShellState.settingsOpen = true;
                                } else Updates.upgrade(I18n.tr("Xong — Enter để đóng cửa sổ này."));
                            }
                        }
                    }
                    Component {
                        id: tile_couch
                        QuickToggle {
                            icon: "weekend"
                            label: I18n.tr("Chế độ sofa")
                            onToggled: { ShellState.close(); Couch.toggle(); }
                        }
                    }
                    Component {
                        id: tile_magnifier
                        QuickToggle {
                            icon: "zoom_in"
                            label: I18n.tr("Kính lúp")
                            onToggled: Magnifier.later()
                        }
                    }
                    Component {
                        id: tile_colorpick
                        QuickToggle {
                            icon: "colorize"
                            label: I18n.tr("Lấy màu")
                            onToggled: Screenshot.later("color")
                        }
                    }
                    Component {
                        id: tile_record
                        QuickToggle {
                            icon: Recorder.recording ? "stop_circle" : "screen_record"
                            label: Recorder.recording ? I18n.tr("Dừng quay") : I18n.tr("Quay màn hình")
                            sublabel: Recorder.available ? (Recorder.recording ? (Recorder.paused ? I18n.tr("Đã tạm dừng") : I18n.tr("Đang quay…")) : I18n.tr("Toàn màn hình")) : I18n.tr("Cần wf-recorder")
                            checked: Recorder.recording
                            onToggled: { if (!Recorder.available) return; if (!Recorder.recording) ShellState.close(); Recorder.toggle("screen"); }
                            hasDetails: Recorder.available
                            onDetails: { Recorder.listRecordings(); win.page = "recordings"; }
                        }
                    }
                    Component {
                        id: tile_recpause
                        QuickToggle {
                            avail: Recorder.recording && Recorder.canPause
                            icon: Recorder.paused ? "play_circle" : "pause_circle"
                            label: Recorder.paused ? I18n.tr("Quay tiếp") : I18n.tr("Tạm dừng quay")
                            checked: Recorder.paused
                            onToggled: Recorder.togglePause()
                        }
                    }
                    Component {
                        id: tile_recdiscard
                        QuickToggle {
                            avail: Recorder.recording
                            icon: "delete"
                            label: I18n.tr("Huỷ bản ghi")
                            sublabel: I18n.tr("Dừng, không lưu")
                            onToggled: Recorder.discard()
                        }
                    }
                    Component {
                        id: tile_region
                        QuickToggle {
                            avail: Recorder.canRegion && !Recorder.recording
                            icon: "crop_free"
                            label: I18n.tr("Quay một vùng")
                            onToggled: { ShellState.close(); Recorder.toggle("region"); }
                        }
                    }
                    Component {
                        id: tile_replay
                        QuickToggle {
                            avail: Recorder.replayAvailable && !Recorder.recording
                            icon: "replay"
                            label: I18n.tr("Ghi lại liên tục")
                            sublabel: Recorder.replaying ? I18n.tr("Giữ %1 giây vừa qua").arg(Recorder.replaySeconds)
                                    : Recorder.replayEnabled ? I18n.tr("Tạm dừng (khoá màn / chạy pin)") : I18n.tr("Tắt")
                            checked: Recorder.replayEnabled
                            onToggled: Config.set("recorder.replay", !Recorder.replayEnabled)
                            hasDetails: Recorder.replaying
                            detailsIcon: "save"
                            detailsTooltip: I18n.tr("Lưu đoạn vừa qua")
                            onDetails: { ShellState.close(); Recorder.saveReplay(); }
                        }
                    }
                }

                Repeater {
                    model: win.page === "main" && Updates.count > 0 ? Updates.news : []
                    MenuRow {
                        required property var modelData
                        icon: "campaign"
                        label: I18n.tr("Tin Arch: ") + modelData.title
                        onActivated: { ShellState.close(); Updates.openNews(modelData); }
                    }
                }


                ColumnLayout {
                    Layout.fillWidth: true
                    visible: win.page === "a11y"
                    onVisibleChanged: if (visible) A11y.checkOrca()
                    spacing: Theme.spacing.small
                    StyledText { text: I18n.tr("Trợ năng"); size: "larger"; font.weight: Font.DemiBold }
                    Repeater {
                        model: [{ k: "large", icon: "format_size", t: I18n.tr("Chữ lớn"), d: I18n.tr("Shell và ứng dụng GTK ×1,25; tắt thì trả cỡ cũ") },
                                { k: "contrast", icon: "contrast", t: I18n.tr("Tương phản cao"), d: I18n.tr("Chữ 7:1, bỏ kính mờ") },
                                { k: "motion", icon: "motion_photos_paused", t: I18n.tr("Giảm chuyển động"), d: I18n.tr("Hiệu ứng tức thì, dừng chuyển động trang trí") }]
                        RowLayout {
                            id: a11yRow
                            required property var modelData
                            Layout.fillWidth: true
                            spacing: Theme.spacing.normal
                            MaterialIcon { icon: a11yRow.modelData.icon; font.pixelSize: 22; color: Theme.colors.m3primary }
                            ColumnLayout {
                                Layout.fillWidth: true
                                spacing: 0
                                StyledText { Layout.fillWidth: true; text: a11yRow.modelData.t; elide: Text.ElideRight }
                                StyledText { Layout.fillWidth: true; text: a11yRow.modelData.d; size: "small"; color: Theme.colors.m3onSurfaceVariant; wrapMode: Text.Wrap }
                            }
                            StyledSwitch {
                                checked: A11y.on.indexOf(a11yRow.modelData.k) >= 0
                                onToggled: a11yRow.modelData.k === "large" ? A11y.setLarge(checked) : a11yRow.modelData.k === "contrast" ? A11y.setContrast(checked) : A11y.setMotion(checked)
                            }
                        }
                    }
                    RowLayout {
                        Layout.fillWidth: true
                        spacing: Theme.spacing.normal
                        opacity: A11y.orca.installed ? 1 : 0.6
                        MaterialIcon { icon: "record_voice_over"; font.pixelSize: 22; color: Theme.colors.m3primary }
                        ColumnLayout {
                            Layout.fillWidth: true
                            spacing: 0
                            StyledText { Layout.fillWidth: true; text: I18n.tr("Trình đọc màn hình (Orca)"); elide: Text.ElideRight }
                            StyledText {
                                Layout.fillWidth: true
                                text: A11y.orca.installed ? I18n.tr("Đọc to nội dung trên màn hình · Mod+Alt+S") : I18n.tr("Chưa cài — cài gói orca rồi mở lại menu này")
                                size: "small"; color: Theme.colors.m3onSurfaceVariant; wrapMode: Text.Wrap
                            }
                        }
                        StyledSwitch {
                            enabled: A11y.orca.installed
                            checked: A11y.orca.running
                            onToggled: A11y.setOrca(checked)
                        }
                    }
                    RowLayout {
                        Layout.fillWidth: true
                        spacing: Theme.spacing.normal
                        MaterialIcon { icon: "zoom_in"; font.pixelSize: 22; color: Theme.colors.m3primary }
                        ColumnLayout {
                            Layout.fillWidth: true
                            spacing: 0
                            StyledText { Layout.fillWidth: true; text: I18n.tr("Kính lúp"); elide: Text.ElideRight }
                            StyledText { Layout.fillWidth: true; text: I18n.tr("Phóng to ảnh màn hình đóng băng · Mod+Alt+Z"); size: "small"; color: Theme.colors.m3onSurfaceVariant; wrapMode: Text.Wrap }
                        }
                        Chip { text: I18n.tr("Mở"); icon: "zoom_in"; onClicked: Magnifier.later() }
                    }
                }

                ColumnLayout {
                    id: hs
                    Layout.fillWidth: true
                    visible: win.page === "hotspot"
                    spacing: Theme.spacing.small
                    property bool reveal: false
                    RowLayout {
                        Layout.fillWidth: true
                        StyledText { Layout.fillWidth: true; text: I18n.tr("Điểm phát Wi-Fi"); size: "larger"; font.weight: Font.DemiBold }
                        StyledSwitch { real: Hotspot.active; enabled: !Hotspot.busy && (Hotspot.active || !!Hotspot.ifname); onToggled: Hotspot.toggle() }
                    }
                    StyledText {
                        Layout.fillWidth: true
                        text: Hotspot.active ? I18n.tr("Đang phát · %1 thiết bị đã kết nối").arg(Hotspot.clients)
                                             : !Hotspot.ifname ? I18n.tr("Máy này không có card Wi-Fi nên không phát được.")
                                             : I18n.tr("Chia sẻ kết nối hiện tại qua Wi-Fi (%1). Wi-Fi của máy sẽ rời mạng đang nối.").arg(Hotspot.ifname)
                        size: "small"; color: Theme.colors.m3onSurfaceVariant; wrapMode: Text.Wrap
                    }
                    Repeater {
                        model: [{ id: "ssid", label: I18n.tr("Tên mạng (SSID)") }, { id: "pw", label: I18n.tr("Mật khẩu (8–63 ký tự, để trống = giữ nguyên)") }]
                        ColumnLayout {
                            required property var modelData
                            Layout.fillWidth: true
                            spacing: 2
                            StyledText { text: parent.modelData.label; size: "small"; color: Theme.colors.m3onSurfaceVariant }
                            StyledRect {
                                Layout.fillWidth: true
                                implicitHeight: 40
                                radius: Theme.rounding.normal
                                color: Theme.colors.m3surfaceContainerHigh
                                RowLayout {
                                    anchors.fill: parent
                                    anchors.leftMargin: Theme.padding.normal
                                    anchors.rightMargin: Theme.padding.small
                                    TextInput {
                                        id: hsField
                                        Keys.onPressed: e => EmacsKeys.handle(hsField, e, [], hsField.isPw)
                                        readonly property bool isPw: parent.parent.parent.modelData.id === "pw"
                                        Layout.fillWidth: true
                                        clip: true
                                        color: Theme.colors.m3onSurface
                                        font.family: Theme.fontFamily
                                        font.pixelSize: Theme.fontSize.normal
                                        echoMode: isPw && !hs.reveal ? TextInput.Password : TextInput.Normal
                                        text: isPw ? Hotspot.password : Hotspot.ssid
                                        onTextChanged: if (isPw) hs.pw = text; else hs.ssid = text
                                        onAccepted: hs.apply()
                                    }
                                    IconButton { visible: hsField.isPw; icon: hs.reveal ? "visibility_off" : "visibility"; tooltip: hs.reveal ? I18n.tr("Ẩn mật khẩu") : I18n.tr("Hiện mật khẩu"); padding: 4; onClicked: hs.reveal = !hs.reveal }
                                }
                            }
                        }
                    }
                    property string ssid: ""
                    property string pw: ""
                    function apply(): void {
                        if (!Hotspot.save(ssid.trim(), pw === Hotspot.password ? "" : pw)) Hotspot.error = I18n.tr("Tên 1–32 byte; mật khẩu 8–63 ký tự ASCII, không có khoảng trắng ở hai đầu");
                    }
                    RowLayout {
                        Layout.fillWidth: true
                        StyledText { Layout.fillWidth: true; visible: Hotspot.error !== ""; text: Hotspot.error; size: "small"; color: Theme.colors.m3error; wrapMode: Text.Wrap }
                        Item { Layout.fillWidth: true; visible: Hotspot.error === "" }
                        Chip { text: I18n.tr("Lưu"); icon: "save"; onClicked: hs.apply() }
                    }
                }

                NotificationHistory {
                    Layout.fillWidth: true
                    visible: win.page === "notifs"
                }

                PrintersPage {
                    Layout.fillWidth: true
                    visible: win.page === "printers"
                }

                ColumnLayout {
                    Layout.fillWidth: true
                    visible: win.page === "recordings"
                    spacing: Theme.spacing.small
                    RowLayout {
                        Layout.fillWidth: true
                        StyledText { Layout.fillWidth: true; text: I18n.tr("Bản ghi màn hình"); size: "larger"; font.weight: Font.DemiBold }
                        Chip { text: I18n.tr("Mở thư mục"); icon: "folder_open"; onClicked: { win.close(); Quickshell.execDetached(Open.dirArgv(Recorder.recordingsDir)); } }
                    }
                    StyledText {
                        visible: Recorder.recordings.length === 0
                        Layout.alignment: Qt.AlignHCenter
                        Layout.topMargin: Theme.spacing.large
                        text: I18n.tr("Chưa có bản ghi nào")
                        color: Theme.colors.m3onSurfaceVariant
                    }
                    Repeater {
                        model: Recorder.recordings
                        StyledRect {
                            id: recRow
                            required property var modelData
                            Layout.fillWidth: true
                            implicitHeight: 52
                            radius: Theme.rounding.normal
                            color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
                            RowLayout {
                                anchors.fill: parent
                                anchors.leftMargin: Theme.padding.normal
                                anchors.rightMargin: Theme.padding.normal
                                spacing: Theme.spacing.normal
                                MaterialIcon { icon: "movie"; font.pixelSize: 22; color: Theme.colors.m3primary }
                                ColumnLayout {
                                    Layout.fillWidth: true
                                    spacing: 0
                                    StyledText { Layout.fillWidth: true; text: recRow.modelData.name; elide: Text.ElideMiddle; font.weight: Font.DemiBold }
                                    StyledText { text: Qt.formatDateTime(new Date(recRow.modelData.time), "dd/MM/yyyy hh:mm") + " · " + Si.formatBytes(recRow.modelData.size); size: "small"; color: Theme.colors.m3onSurfaceVariant }
                                }
                            }
                            StateLayer { radius: recRow.radius; onActivated: { win.close(); Quickshell.execDetached(["xdg-open", recRow.modelData.path]); } }
                        }
                    }
                }
            }
        }
    }
}
