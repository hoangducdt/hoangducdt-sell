import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."
import "../../gamehud"
import "../../../lib/gamehud.js" as H
import "../../../lib/crosshair.js" as C

// Gaming (6.144.1): tabs — Game HUD (5.72, docs/5.72-game-hud.md): the panel of game numbers drawn by the shell — what shows,
// where, how it looks, and the Vulkan layer that measures FPS. Every change shows in the preview.
ColumnLayout {
    id: page
    spacing: Theme.spacing.small

    readonly property var cfg: GameHud.cfg
    // the GPU's name (and numbers) while the page is open: the preview names this machine's parts
    property int held: 0
    Component.onCompleted: held = SysInfo.acquire(["gpu", "cpu"], true)
    Component.onDestruction: if (held) SysInfo.release(held)
    function put(k: string, v: var): void { Config.set("gameHud." + k, v); }
    // sample numbers for the previews (a game at ~60 FPS)
    readonly property var sampleStat: ({ fps: 58, avg: 61, low1: 47, low01: 39,
                                         ft: Array.from({ length: 120 }, (_, i) => 16000 + 2500 * Math.sin(i / 5) + (i % 17 === 0 ? 9000 : 0)) })
    readonly property var sampleHw: ({ gpuUse: 72, gpuTemp: 64, gpuPower: 151, vramUsed: 7900, vramTotal: 12288, cpuUse: 41, cpuTemp: 71,
                                       cpuPower: 88, ramUsed: 15800, ramTotal: 32000, gpuName: GameHud.hw.gpuName, cpuName: GameHud.hw.cpuName,
                                       gpuVendor: GameHud.hw.gpuVendor, cpuVendor: GameHud.hw.cpuVendor })   // the names as detected on this machine

    // 6.135.2: the crosshair (modules/gamehud/Crosshair.qml, lib/crosshair.js) — every change is a new code
    readonly property string xCode: String(Config.get("crosshair.code", "0;P;c;1;h;0;0l;4;0o;2;0a;1;1b;0"))
    readonly property var xStyle: C.parse(xCode) ?? C.DEFAULT
    property bool xBad: false
    function putX(style: var): void { Config.set("crosshair.code", C.encode(style)); page.xBad = false; }

    // 6.144.1: one page for gaming, in tabs (docs/6.144.1-gaming-tabs.md)
    SettingTabs {
        tabs: [{ label: "Game HUD", icon: "monitoring" }, { label: I18n.tr("Tay cầm"), icon: "sports_esports" }, { label: I18n.tr("Tâm ngắm"), icon: "point_scan" }, { label: I18n.tr("Hồ sơ game"), icon: "tune" }, { label: I18n.tr("Thư viện Steam"), icon: "folder_special", visible: SteamLibs.installed }]
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
        StyledText {
            Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
            text: I18n.tr("Bảng thông số hiện trên game (cả khi toàn màn hình): FPS, AVG, 1% / 0.1% low, frametime từ Vulkan layer của shell; GPU, CPU, RAM, VRAM. Bấm Mod+Shift+F12 để bật/tắt trong game.")
        }

        // ── live preview, over a dark sample of a game ──
        StyledRect {
            Layout.fillWidth: true
            implicitHeight: Math.max(160, preview.implicitHeight + 32)
            radius: Theme.rounding.normal
            color: "#1d2733"
            clip: true
            Rectangle { anchors.fill: parent; radius: parent.radius; gradient: Gradient { GradientStop { position: 0; color: "#33465a" } GradientStop { position: 1; color: "#141a20" } } }
            HudContent {
                id: preview
                cfg: page.cfg; stat: page.sampleStat; hw: page.sampleHw; game: I18n.tr("Tên game")
                x: page.cfg.corner.indexOf("left") > 0 ? 16 : parent.width - width - 16
                y: page.cfg.corner.indexOf("top") === 0 ? 16 : parent.height - height - 16
                width: implicitWidth; height: implicitHeight
            }
        }

        SectionTitle { text: "Hiển thị" }
        SettingRow {
            icon: "sports_esports"; title: I18n.tr("Bật bảng thông số game"); description: I18n.tr("Tắt: không nghe Vulkan layer, không bao giờ hiện")
            CfgSwitch { key: "gameHud.enabled"; def: true }
        }
        SettingRow {
            icon: "auto_awesome"; title: I18n.tr("Tự hiện khi chơi game"); description: I18n.tr("Khi chế độ chơi game bật hoặc cửa sổ đang dùng gửi khung hình qua layer; Mod+Shift+F12 vẫn bật/tắt tay")
            CfgSwitch { key: "gameHud.auto"; def: true }
        }
        SettingRow {
            icon: "view_quilt"; title: I18n.tr("Kiểu"); description: I18n.tr("Bấm vào mẫu")
            Row {
                spacing: Theme.spacing.normal
                Repeater {
                    model: [{ v: "panel", l: I18n.tr("Bảng") }, { v: "strip", l: I18n.tr("Dải") }]
                    StyledRect {
                        id: styleCard
                        required property var modelData
                        readonly property bool sel: page.cfg.style === modelData.v
                        implicitWidth: sample.width * sample.scale + 24
                        implicitHeight: sample.height * sample.scale + 40
                        radius: Theme.rounding.normal
                        color: sel ? Theme.tint(Theme.colors.m3primaryContainer) : Theme.tint(Theme.colors.m3surfaceContainerHighest)
                        border.width: sel ? 2 : 1
                        border.color: sel ? Theme.colors.m3primary : Qt.alpha(Theme.colors.m3onSurface, 0.15)
                        HudContent {
                            id: sample
                            transformOrigin: Item.TopLeft
                            scale: Math.min(0.6, 320 / Math.max(1, implicitWidth))   // (the strip is long: never past the window)
                            // drawn full size, then scaled smoothly: scaled directly, a 1 px line falls between
                            // two pixels and disappears (the panel lost the line under its GPU row)
                            layer.enabled: true; layer.smooth: true; layer.mipmap: true
                            x: 12; y: 10
                            width: implicitWidth; height: implicitHeight
                            cfg: Object.assign({}, page.cfg, { style: styleCard.modelData.v, scale: 1, blocks: ["fps", "gpu", "cpu"] })
                            stat: page.sampleStat; hw: page.sampleHw
                        }
                        StyledText { anchors.bottom: parent.bottom; anchors.bottomMargin: 6; anchors.horizontalCenter: parent.horizontalCenter; text: styleCard.modelData.l; size: "small" }
                        MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: { Sounds.play("tick"); page.put("style", styleCard.modelData.v); } }
                    }
                }
            }
        }
        SettingRow {
            icon: "view_list"; title: I18n.tr("Các khối"); description: I18n.tr("Kiểu Bảng giữ bố cục của mẫu, thứ tự chỉ đổi ở kiểu Dải; ✕ để ẩn, + để thêm lại")
            HudBlocksEditor { Layout.preferredWidth: 420; blocks: page.cfg.blocks; onEdited: l => page.put("blocks", l) }
        }
        // 6.114: where the "net" block pings (lib/netping.js)
        SettingRow {
            icon: "network_ping"; title: I18n.tr("Ping tới"); description: I18n.tr("Khối Mạng: ping, độ dao động (jitter), mất gói trong 30 giây gần nhất; chỉ đo khi HUD đang hiện khối này")
            Segmented {
                options: [{ value: "cloudflare", label: "Cloudflare" }, { value: "google", label: "Google" }, { value: "router", label: I18n.tr("Router") }]
                value: page.cfg.netTarget; onPicked: v => page.put("netTarget", v)
            }
        }

        SectionTitle { text: "Vị trí" }
        SettingRow {
            icon: "picture_in_picture"; title: I18n.tr("Góc"); description: I18n.tr("Bấm vào góc trên màn hình mẫu")
            StyledRect {
                id: scr
                implicitWidth: 176; implicitHeight: 104
                radius: Theme.rounding.normal
                color: Theme.tint(Theme.colors.m3surfaceContainerHighest)
                border.width: 1
                border.color: Qt.alpha(Theme.colors.m3onSurface, 0.15)
                Repeater {
                    model: H.CORNERS
                    StyledRect {
                        id: spot
                        required property string modelData
                        readonly property bool sel: page.cfg.corner === modelData
                        width: 46; height: 22; radius: 6
                        x: 8 + (scr.width - 16 - width) * (modelData.indexOf("left") > 0 ? 0 : 1)
                        y: 8 + (scr.height - 16 - height) * (modelData.indexOf("top") === 0 ? 0 : 1)
                        color: sel ? Theme.colors.m3primary : Qt.alpha(Theme.colors.m3onSurface, ma.containsMouse ? 0.25 : 0.12)
                        MouseArea { id: ma; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
                            onClicked: { Sounds.play("tick"); page.put("corner", spot.modelData); } }
                    }
                }
            }
        }
        SettingRow {
            icon: "swap_horiz"; title: I18n.tr("Cách mép ngang")
            ValueSlider { from: 0; to: 400; stepSize: 2; suffix: " px"; value: page.cfg.offsetX; onMoved: v => page.put("offsetX", Math.round(v)) }
        }
        SettingRow {
            icon: "swap_vert"; title: I18n.tr("Cách mép dọc")
            ValueSlider { from: 0; to: 400; stepSize: 2; suffix: " px"; value: page.cfg.offsetY; onMoved: v => page.put("offsetY", Math.round(v)) }
        }
        SettingRow {
            icon: "monitor"; title: I18n.tr("Màn hình")
            Segmented {
                options: [{ value: "", label: I18n.tr("Màn đang dùng") }].concat(Quickshell.screens.map(s => ({ value: s.name, label: s.name })))
                // (saved by monitor key: the HUD follows the monitor to another port — audit 6 R3#M2)
                value: page.cfg.output ? Config.portOf(page.cfg.output) : ""; onPicked: v => page.put("output", v ? Config.screenKey(v) : "")
            }
        }

        SectionTitle { text: "Giao diện bảng" }
        SettingRow {
            icon: "format_size"; title: I18n.tr("Cỡ")
            ValueSlider { from: 0.6; to: 2; stepSize: 0.1; decimals: 1; suffix: "×"; value: page.cfg.scale; onMoved: v => page.put("scale", Math.round(v * 10) / 10) }
        }
        SettingRow {
            icon: "opacity"; title: I18n.tr("Độ đục nền"); description: I18n.tr("0% = không nền: chỉ các ô viền màu nằm trên game")
            ValueSlider { from: 0; to: 100; stepSize: 5; suffix: "%"; value: Math.round(page.cfg.opacity * 100); onMoved: v => page.put("opacity", Math.round(v) / 100) }
        }
        SettingRow {
            icon: "blur_on"; title: I18n.tr("Làm mờ phía sau"); description: I18n.tr("Kính mờ như các panel của shell — chỉ khi có nền (độ đục trên 0%)")
            CfgSwitch { key: "gameHud.blur"; def: false }
        }
        Repeater {
            model: [{ k: "gpuColor", l: I18n.tr("Màu nhóm GPU"), v: "gpuVendor", fb: Theme.colors.m3primary },
                    { k: "cpuColor", l: I18n.tr("Màu nhóm CPU"), v: "cpuVendor", fb: Theme.colors.m3tertiary }]
            SettingRow {
                id: colorRow
                required property var modelData
                readonly property string cur: page.cfg[modelData.k]
                readonly property string vendor: GameHud.hw[modelData.v] ?? ""
                readonly property string maker: H.colorFor("auto", vendor)
                icon: "palette"; title: modelData.l
                description: cur === "auto" ? (maker !== "" ? I18n.tr("Theo hãng (%1): %2").arg(vendor.toUpperCase()).arg(maker) : I18n.tr("Theo hãng — chưa nhận ra hãng, dùng màu giao diện"))
                    : cur === "" ? I18n.tr("Theo màu giao diện") : cur
                ColumnLayout {
                    // never wider than the picker (else the row's text is squeezed into a narrow column)
                    Layout.maximumWidth: 320
                    spacing: Theme.spacing.small
                    Row {
                        spacing: Theme.spacing.small
                        Chip { text: I18n.tr("Theo hãng"); selected: colorRow.cur === "auto"; onClicked: page.put(colorRow.modelData.k, "auto") }
                        Chip { text: I18n.tr("Theo giao diện"); selected: colorRow.cur === ""; onClicked: page.put(colorRow.modelData.k, "") }
                        Chip { text: I18n.tr("Màu riêng"); selected: colorRow.cur !== "" && colorRow.cur !== "auto"
                            onClicked: if (colorRow.cur === "" || colorRow.cur === "auto") page.put(colorRow.modelData.k, colorRow.maker || String(colorRow.modelData.fb)) }
                    }
                    ColorPicker {
                        visible: colorRow.cur !== "" && colorRow.cur !== "auto"
                        Layout.preferredWidth: 320
                        value: colorRow.cur.charAt(0) === "#" ? colorRow.cur : (colorRow.maker || "#76B900")
                        onPicked: hex => apply.restart()
                        Timer { id: apply; interval: 300; onTriggered: page.put(colorRow.modelData.k, parent.value) }
                    }
                }
            }
        }
        SettingRow {
            icon: "speed"; title: I18n.tr("FPS đổi màu dưới"); description: I18n.tr("Dưới mức thấp: màu báo lỗi; giữa hai mức: màu thứ ba; trên mức cao: màu chính")
            RowLayout {
                spacing: Theme.spacing.small
                ValueSlider { from: 10; to: 240; stepSize: 5; value: page.cfg.thresholds[0]; onMoved: v => page.put("thresholds", [Math.round(v), Math.max(Math.round(v), page.cfg.thresholds[1])]) }
                ValueSlider { from: 10; to: 240; stepSize: 5; value: page.cfg.thresholds[1]; onMoved: v => page.put("thresholds", [Math.min(page.cfg.thresholds[0], Math.round(v)), Math.round(v)]) }
            }
        }
        SettingRow {
            icon: "update"; title: I18n.tr("Nhịp cập nhật"); description: I18n.tr("Ngắn hơn: số mới hơn, tốn thêm chút CPU")
            ValueSlider { from: 250; to: 2000; stepSize: 250; suffix: " ms"; value: page.cfg.periodMs; onMoved: v => page.put("periodMs", Math.round(v)) }
        }

        SectionTitle { text: "Đo FPS (Vulkan layer)" }
        SettingRow {
            icon: GameHud.layerState === "ok" && (GameHud.listenerState === "ok" || GameHud.listenerState === "") ? "check_circle" : "error"
            title: I18n.tr("Layer đo FPS")
            description: GameHud.listenerState === "busy" ? I18n.tr("Một shell khác đang nhận số đo — tắt bớt một shell")
                : GameHud.listenerState === "failed" ? I18n.tr("Bộ nhận số đo dừng sau nhiều lần lỗi (cần python3) — tắt rồi bật lại bảng thông số game")
                : GameHud.building ? I18n.tr("Đang build…")
                : GameHud.layerState === "ok" ? I18n.tr("Đã cài, đúng phiên bản")
                : GameHud.layerState === "stale" ? I18n.tr("Đã cài nhưng cũ hơn shell — nên build lại")
                : GameHud.layerState === "noheaders" ? I18n.tr("Thiếu gói vulkan-headers để build")
                : GameHud.layerState === "nocompiler" ? I18n.tr("Thiếu trình biên dịch C (gói gcc) để build")
                : GameHud.layerState === "failed" ? I18n.tr("Build hỏng: %1").arg(GameHud.layerMessage)
                : GameHud.layerState === "missing" ? I18n.tr("Chưa cài") : I18n.tr("Đang kiểm tra…")
            Chip { text: I18n.tr("Build lại"); icon: "build"; onClicked: GameHud.rebuildLayer() }
        }
        SettingRow {
            icon: "public"; title: I18n.tr("Đo cho")
            description: page.cfg.layerMode === "all"
                ? I18n.tr("Mọi game mở sau khi bật (biến SELL_FPS=1 trong môi trường của niri; Steam mở trước đó cần mở lại)")
                : I18n.tr("Chỉ game có launch option: SELL_FPS=1 %command%")
            Segmented {
                options: [{ value: "all", label: I18n.tr("Mọi game") }, { value: "per-game", label: I18n.tr("Từng game") }]
                value: page.cfg.layerMode; onPicked: v => page.put("layerMode", v)
            }
        }
        SettingRow {
            icon: "block"; title: I18n.tr("Không đo các chương trình"); description: I18n.tr("Game có anti-cheat khó tính, trình duyệt… — layer bỏ qua hoàn toàn")
            HudExcludeEditor { Layout.preferredWidth: 460; names: page.cfg.exclude; onEdited: l => page.put("exclude", l) }
        }

            // 6.148: the report after a play session (services/GameSessions.qml)
            SectionTitle { text: "Phiên chơi" }
            SettingRow {
                icon: "notifications"; title: I18n.tr("Báo cáo khi tắt game")
                description: I18n.tr("Thời gian chơi, AVG / 1% / 0.1% low, nhiệt độ cao nhất, công suất trung bình — đo cả khi bảng thông số đang ẩn")
                CfgSwitch { key: "gameSessions.notify"; def: true }
            }
            SettingRow {
                icon: "history"; title: I18n.tr("Lưu lịch sử phiên chơi"); description: I18n.tr("20 phiên gần nhất mỗi game, chỉ trên máy này")
                CfgSwitch { key: "gameSessions.enabled"; def: true }
            }
            SettingRow {
                icon: "timer"; title: I18n.tr("Bỏ qua phiên ngắn hơn")
                ValueSlider { from: 1; to: 30; stepSize: 1; suffix: I18n.tr(" phút"); value: Config.get("gameSessions.minMinutes", 2); onMoved: v => Config.set("gameSessions.minMinutes", Math.round(v)) }
            }
            GameSessionHistory { Layout.fillWidth: true }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
        // 6.119: gamepads (services/Gamepads.qml)
        SettingRow {
            icon: "sports_esports"; title: I18n.tr("Tay cầm đang cắm")
            description: Gamepads.pads.length ? Gamepads.chip.tip.split("\n").join(" · ") : I18n.tr("Chưa thấy tay cầm nào")
        }
        // 6.144.2: what the pad sends, live
        SectionTitle { text: "Kiểm tra tay cầm" }
        GamepadTester { Layout.fillWidth: true }
        SettingRow {
            icon: "battery_horiz_050"; title: I18n.tr("Chip tay cầm trên bar"); description: I18n.tr("Khi có tay cầm: biểu tượng + pin thấp nhất (đỏ khi ≤ 15 %); bấm mở bàn công cụ chơi game")
            CfgSwitch { key: "gamepad.chip"; def: true }
        }
        // 6.119.2: combos → actions
        SettingRow {
            icon: "gamepad"; title: I18n.tr("Gán nút tay cầm"); description: I18n.tr("Bấm tổ hợp trên tay cầm để chạy một thao tác của shell (không đổi nút trong game)")
            GamepadBindings { Layout.preferredWidth: 520 }
        }

        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
        SettingRow {
            icon: "point_scan"; title: I18n.tr("Tâm ngắm phủ màn hình")
            description: I18n.tr("Vẽ bởi shell giữa màn, trên cả game toàn màn hình, xuyên chuột; không chạm vào game · qs -c hoangducdt ipc call crosshair toggle")
            CfgSwitch { key: "crosshair.enabled"; def: false }
        }
        SettingRow {
            enabled: Config.get("crosshair.enabled", false) === true; opacity: enabled ? 1 : 0.4
            icon: "auto_awesome"; title: I18n.tr("Chỉ hiện khi chơi game"); description: I18n.tr("Khi chế độ chơi game bật hoặc Game HUD đang theo dõi một game")
            CfgSwitch { key: "crosshair.auto"; def: true }
        }
        // big previews, on light and dark
        RowLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            Repeater {
                model: ["#d9d4c7", "#1d2733"]
                Rectangle {
                    required property string modelData
                    Layout.fillWidth: true
                    implicitHeight: 120
                    radius: Theme.rounding.normal
                    color: modelData
                    CrosshairView { anchors.centerIn: parent; style: page.xStyle; zoom: 3; width: implicitWidth; height: implicitHeight }
                }
            }
        }
        TilePicker {
            tileWidth: 120
            previewHeight: 64
            value: C.presetOf(page.xStyle)
            options: C.PRESETS.map(p => ({ value: p.id, label: p.label }))
            preview: Rectangle {
                width: parent.availWidth; height: parent.availHeight; radius: Theme.rounding.small
                color: "#1d2733"
                CrosshairView {
                    anchors.centerIn: parent; zoom: 2; width: implicitWidth; height: implicitHeight
                    style: C.parse(C.applyPreset(page.xStyle, parent.parent.optValue)) ?? C.DEFAULT
                }
            }
            onPicked: v => Config.set("crosshair.code", C.applyPreset(page.xStyle, v))
        }
        SettingRow {
            icon: "palette"; title: I18n.tr("Màu tâm ngắm")
            Row {
                spacing: Theme.spacing.small
                Repeater {
                    model: C.COLORS
                    Rectangle {
                        required property string modelData
                        width: 26; height: 26; radius: 13
                        color: modelData
                        border.width: page.xStyle.color === modelData ? 3 : 1
                        border.color: page.xStyle.color === modelData ? Theme.colors.m3primary : Theme.colors.m3outline
                        MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: page.putX(C.withValue(page.xStyle, "color", parent.modelData)) }
                    }
                }
            }
        }
        SettingRow {
            icon: "straighten"; title: I18n.tr("Độ dài vạch")
            ValueSlider { from: 0; to: 20; stepSize: 1; suffix: " px"; value: page.xStyle.inner.length; onMoved: v => page.putX(C.withValue(page.xStyle, "inner.length", Math.round(v))) }
        }
        SettingRow {
            icon: "line_weight"; title: I18n.tr("Độ dày vạch")
            ValueSlider { from: 1; to: 10; stepSize: 1; suffix: " px"; value: page.xStyle.inner.thickness; onMoved: v => page.putX(C.withValue(page.xStyle, "inner.thickness", Math.round(v))) }
        }
        SettingRow {
            icon: "open_in_full"; title: I18n.tr("Khoảng hở giữa")
            ValueSlider { from: 0; to: 20; stepSize: 1; suffix: " px"; value: page.xStyle.inner.offset; onMoved: v => page.putX(C.withValue(page.xStyle, "inner.offset", Math.round(v))) }
        }
        SettingRow {
            icon: "fiber_manual_record"; title: I18n.tr("Chấm giữa")
            StyledSwitch { checked: page.xStyle.dot; onToggled: page.putX(C.withValue(page.xStyle, "dot", checked)) }
        }
        SettingRow {
            icon: "radio_button_unchecked"; title: I18n.tr("Vòng tròn")
            StyledSwitch { checked: page.xStyle.ring?.show === true; onToggled: page.putX(C.withValue(page.xStyle, "ring.show", checked)) }
        }
        SettingRow {
            visible: page.xStyle.ring?.show === true
            icon: "adjust"; title: I18n.tr("Bán kính vòng")
            ValueSlider { from: 2; to: 40; stepSize: 1; suffix: " px"; value: page.xStyle.ring?.radius ?? 8; onMoved: v => page.putX(C.withValue(page.xStyle, "ring.radius", Math.round(v))) }
        }
        SettingRow {
            visible: page.xStyle.ring?.show === true
            icon: "line_weight"; title: I18n.tr("Độ dày vòng")
            ValueSlider { from: 1; to: 10; stepSize: 1; suffix: " px"; value: page.xStyle.ring?.thickness ?? 2; onMoved: v => page.putX(C.withValue(page.xStyle, "ring.thickness", Math.round(v))) }
        }
        SettingRow {
            icon: "border_outer"; title: I18n.tr("Viền đen")
            description: I18n.tr("Dễ thấy trên nền sáng")
            StyledSwitch { checked: page.xStyle.outline; onToggled: page.putX(C.withValue(page.xStyle, "outline", checked)) }
        }
        SettingRow {
            icon: "code"; title: I18n.tr("Mã tâm ngắm")
            description: page.xBad ? I18n.tr("Mã không đọc được — giữ mã cũ") : I18n.tr("Dán mã dạng 0;P;… từ game bắn súng (Enter để áp dụng)")
            TextBox {
                boxWidth: 320; text: page.xCode; placeholder: "0;P;c;1;…"
                onCommitted: t => { if (C.parse(t)) { Config.set("crosshair.code", t.trim()); page.xBad = false; } else page.xBad = true; }
            }
            Chip { text: I18n.tr("Chép mã"); icon: "content_copy"; onClicked: Clipboard.copyText(page.xCode) }
        }
        }
        // 6.147: per-game profiles (services/GameProfiles.qml)
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            Component.onCompleted: Games.ensure()
            StyledText {
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
                text: I18n.tr("Khi cửa sổ của game đang mở, hồ sơ của nó thay cài đặt chung (Game HUD, tâm ngắm, đèn RGB, chế độ chơi game); đóng game là trở lại như cũ. Game qua Steam có app_id dạng steam_app_<số>; dùng * cho nhiều game.")
            }
            Repeater {
                model: Object.keys(GameProfiles.profiles)
                GameProfileCard { required property string modelData; key: modelData }
            }
            AppPicker {
                Layout.fillWidth: true
                Layout.topMargin: Theme.spacing.small
                title: I18n.tr("Thêm hồ sơ game")
                placeholder: I18n.tr("Gõ tên game / ứng dụng để lọc, hoặc app_id / mẫu (*) rồi Enter")
                exclude: Object.keys(GameProfiles.profiles)
                extra: Games.list.map(g => ({
                    id: g.source === "steam" ? "steam_app_" + g.id : g.id,
                    name: g.title,
                    comment: g.source === "steam" ? "Steam" : (g.runner || g.source),
                    icon: "sports_esports",
                    image: g.cover ? "file://" + g.cover : ""
                }))
                onPicked: id => GameProfiles.set(id, {})
            }
        }
        // 6.157.10: Steam's game libraries — its own tab, only when Steam is installed
        SteamLibsSection { Layout.fillWidth: true }
    }
}
