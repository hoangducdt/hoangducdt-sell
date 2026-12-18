import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."
import "../../bar"
import "../../widgets"
import "../../../lib/datefmt.js" as D
import "../../../lib/barmods.js" as BM
import "../../../lib/styles.js" as Styles
import "../../../lib/sysinfo.js" as Sys
import "../../../lib/custommods.js" as CM
import "../../../lib/bardrawer.js" as BD
import "../../../lib/thresholds.js" as Th
import "../../../lib/quicklook.js" as QL
import "../../../lib/palette.js" as Pal
import "../../../lib/baractions.js" as BA
import "../../../lib/winctl.js" as WC

ColumnLayout {
    id: page

    // (the battery module only where there is a laptop battery)
    readonly property var available: ["actions", "workspaces", "focus", "taskbar", "clock", "visualiser", "media", "tray", "network", "bluetooth", "volume", "keyboard", "locks", "record", "weather", "sysmon", "notifs", "trash", "theme", "osk", "winctl", "aiusage", "github", "slider-volume", "slider-mic", "slider-brightness", "slider-kbd"]
        .concat(Battery.present ? ["battery"] : []).concat(["control", "settings", "power"]).concat(page.custom.map(m => m.id))
        .filter(m => page.inDrawers.indexOf(m) < 0).concat(page.drawers.map(d => d.id))
    // 6.42: drawers (lib/bardrawer.js) — placed on the bar like a module, their modules chosen below
    readonly property var drawers: BD.normalize(Config.get("barDrawers", []))
    readonly property var inDrawers: BD.used(page.drawers)
    readonly property var modulePool: page.available.filter(m => !m.startsWith("drawer-")).concat(page.inDrawers)
    function setDrawers(list: var): void { Config.set("barDrawers", BD.normalize(list)); }
    function editDrawer(id: string, key: string, value: var): void {
        page.setDrawers(page.drawers.map(d => d.id === id ? Object.assign({}, d, { [key]: value }) : d));
    }
    // custom modules (5.43): their own config section, edited below
    readonly property var custom: CM.normalize(Config.get("customModules", []))
    readonly property var blankCustom: ({ id: "", icon: "terminal", label: "", command: "", click: "", onUpdate: "", interval: 60, stream: false, graph: "off", runIf: "", hideEmpty: false, restart: 10, signal: 0 })
    function setCustom(list: var): void { Config.set("customModules", CM.normalize(list)); }
    function editCustom(i: int, key: string, value: var): void {
        const l = page.custom.map(m => Object.assign({}, m));
        if (!l[i]) return;
        l[i][key] = value;
        page.setCustom(l);
    }
    readonly property var names: page.drawers.reduce((o, d) => { o[d.id] = I18n.tr("Ngăn kéo") + " " + d.id.slice(7) + " · " + d.modules.length; return o; },
        page.custom.reduce((o, m) => { o[m.id] = (m.label || I18n.tr("Lệnh")) + " · " + m.icon; return o; }, Object.assign({}, page.baseNames)))
    readonly property var baseNames: ({ actions: I18n.tr("Nút nhanh"), workspaces: "Workspaces", focus: I18n.tr("Cửa sổ đang mở"), taskbar: I18n.tr("Thanh tác vụ"), clock: I18n.tr("Đồng hồ"), visualiser: I18n.tr("Sóng nhạc"), settings: "Settings", control: I18n.tr("Trung tâm điều khiển"), keyboard: I18n.tr("Kiểu bàn phím"), locks: I18n.tr("Num / Caps / Scroll Lock"), record: I18n.tr("Đang quay / mic, camera / giữ màn hình sáng / đang in"), weather: I18n.tr("Thời tiết"), sysmon: I18n.tr("Tài nguyên"), battery: I18n.tr("Pin (laptop)"), media: "Media", tray: I18n.tr("Khay hệ thống"), network: I18n.tr("Mạng"), bluetooth: "Bluetooth", volume: I18n.tr("Âm lượng"), power: I18n.tr("Nút nguồn"), notifs: I18n.tr("Chuông thông báo"), trash: I18n.tr("Thùng rác"), theme: I18n.tr("Đổi giao diện nhanh"), osk: I18n.tr("Bàn phím ảo"), winctl: I18n.tr("Nút cửa sổ đang dùng"), github: "GitHub", aiusage: I18n.tr("Hạn mức AI (Claude Code, Codex, Antigravity)"),
        "slider-volume": I18n.tr("Thanh trượt âm lượng"), "slider-mic": I18n.tr("Thanh trượt micro"), "slider-brightness": I18n.tr("Thanh trượt độ sáng"), "slider-kbd": I18n.tr("Thanh trượt đèn bàn phím") })
    readonly property var groups: sc.get("modules", ({}))

    function setGroup(side: string, list: var): void {
        const g = Object.assign({ left: [], center: [], right: [] }, groups);
        g[side] = list;
        sc.put("modules", g);
    }
    function move(side: string, i: int, d: int): void {
        const l = (groups[side] ?? []).slice();
        const j = i + d;
        if (j < 0 || j >= l.length) return;
        [l[i], l[j]] = [l[j], l[i]];
        setGroup(side, l);
    }

    spacing: Theme.spacing.small

    // 6.44: warning / critical thresholds of the items shown (lib/thresholds.js)
    readonly property var limits: Th.settings(sc.get("sysmon.thresholds", ({})))
    function setLimit(k: string, which: string, v: int): void {
        const all = Object.assign({}, page.limits);
        all[k] = Object.assign({}, all[k], { [which]: v });
        sc.put("sysmon.thresholds", Th.settings(all));
    }
    // Drag state: the chip being dragged follows the pointer as a ghost; on release it is
    // inserted into the group/slot under the pointer.
    property string dragId: ""
    property point dragPos: Qt.point(0, 0)
    property var flows: ({})
    // the slot under the pointer while dragging: { side, idx } (null = outside every group)
    property var dropSlot: null
    function chipsOf(f: var): var { return f.children.filter(c => c.modId !== undefined && c.visible); }
    function slotAt(p: point): var {
        for (const side of BM.SIDES) {
            const f = flows[side];
            if (!f) continue;
            const q = f.mapFromItem(page, p.x, p.y);
            if (q.x < -12 || q.y < -12 || q.x > f.width + 12 || q.y > f.height + 12) continue;
            return { side, idx: BM.insertIndex(chipsOf(f).map(c => ({ x: c.x, y: c.y, w: c.width, h: c.height })), q.x, q.y) };
        }
        return null;
    }
    function drop(): void {
        if (dropSlot && dragId) sc.put("modules", BM.moveModule(groups, dragId, dropSlot.side, dropSlot.idx));
        dragId = "";
        dropSlot = null;
    }
    property string actMod: ""
    readonly property var placed: [].concat(page.groups.left ?? [], page.groups.center ?? [], page.groups.right ?? [])
    readonly property var barActions: Config.get("bar.actions", ({}))
    // 6.62: the module's own right-click menu (bar.actions.<mod>.menu; modules/bar/BarMenu.qml) — opens
    // when "Bấm phải" above is empty
    readonly property var actMenu: (page.barActions[page.actMod] ?? {}).menu ?? []

    // the sections as tabs (6.158: one shown at a time, not one long page)
    SettingTabs {
        tabs: [{ label: I18n.tr("Chung"), icon: "tune" }, { label: I18n.tr("Module"), icon: "view_module" }, { label: I18n.tr("Mô-đun tuỳ biến"), icon: "terminal" }, { label: I18n.tr("Chuột"), icon: "mouse" }, { label: I18n.tr("Ngăn kéo & khay"), icon: "inventory_2" }]
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Thanh trạng thái" }
            ScreenScope { id: sc; section: "bar" }
            SettingRow {
                enabled: !sc.scoped; opacity: enabled ? 1 : 0.4; icon: "toolbar"; title: I18n.tr("Hiện bar")
                CfgSwitch { key: "bar.enabled"; def: true }
            }
            StyledText { text: I18n.tr("Kiểu giao diện"); font.weight: Font.DemiBold; Layout.topMargin: Theme.spacing.small }
            StyledText { text: I18n.tr("Style — hình dáng: bo góc, khoảng cách, bar nổi/dính mép, trong suốt"); size: "small"; color: Theme.colors.m3onSurfaceVariant }
            TilePicker {
                enabled: !sc.scoped; opacity: enabled ? 1 : 0.4;
                tileWidth: 170
                previewHeight: 96
                value: Styles.canonical(Theme.styleName)
                options: Styles.names().map(n => ({ value: n, label: Styles.label(n) }))
                preview: StylePreview { name: parent.optValue; width: parent.availWidth; height: parent.availHeight }
                onPicked: v => Config.set("appearance.style", v)
            }
            SettingRow {
                enabled: !sc.scoped; opacity: enabled ? 1 : 0.4; icon: "crop_free"; title: I18n.tr("Khung quanh màn hình")
                description: I18n.tr("Bar và viền bao quanh màn, panel mọc ra từ khung; Theo kiểu = như style đang chọn")
                Segmented {
                    options: [{ value: null, label: I18n.tr("Theo kiểu") }, { value: true, label: I18n.tr("Bật") }, { value: false, label: I18n.tr("Tắt") }]
                    value: Config.get("appearance.frame", null)
                    onPicked: v => Config.set("appearance.frame", v)
                }
            }
            SettingRow {
                icon: "visibility_off"; title: I18n.tr("Tự ẩn bar"); description: I18n.tr("Trượt khỏi màn hình, đưa chuột chạm mép để hiện (không áp dụng style Khung)")
                StyledSwitch { checked: sc.get("autoHide", false); onToggled: sc.put("autoHide", checked) }
            }
            SettingRow {
                enabled: sc.get("autoHide", false); opacity: enabled ? 1 : 0.4
                icon: "auto_awesome_motion"; title: I18n.tr("Tự ẩn thông minh"); description: I18n.tr("Hiện khi không có cửa sổ nào che chỗ bar, ẩn khi có (cần bật Tự ẩn)")
                StyledSwitch { checked: sc.get("smartHide", false); onToggled: sc.put("smartHide", checked) }
            }
            SettingRow {
                enabled: sc.get("autoHide", false); opacity: enabled ? 1 : 0.4; icon: "timer"; title: I18n.tr("Ẩn sau khi chuột rời bar")
                ValueSlider { from: 0; to: 3000; stepSize: 100; suffix: " ms"; value: sc.get("autoHideDelay", 600); onMoved: v => sc.put("autoHideDelay", Math.round(v)) }
            }
            SettingRow {
                enabled: !sc.scoped; opacity: enabled ? 1 : 0.4; icon: "ads_click"; title: I18n.tr("Rê chuột để mở panel")
                description: I18n.tr("Dừng chuột trên module là mở panel của nó (trừ tìm ứng dụng, lấy màu); rời khỏi module và panel thì tự đóng; bấm vào module để giữ panel mở")
                CfgSwitch { key: "bar.hoverOpen"; def: true }
            }
            SettingRow {
                enabled: !sc.scoped && Config.get("bar.hoverOpen", true); opacity: enabled ? 1 : 0.4; icon: "timer"; title: I18n.tr("Chờ trước khi mở panel")
                CfgSlider { from: 0; to: 1000; stepSize: 20; suffix: " ms"; key: "bar.hoverOpenDelay"; def: 220 }
            }
            // 6.132.1: the centre group as a notch / an island (horizontal bar, groups drawn apart)
            StyledText { text: I18n.tr("Nhóm giữa: tai thỏ / đảo"); font.weight: Font.DemiBold; Layout.topMargin: Theme.spacing.small }
            StyledText {
                Layout.fillWidth: true; wrapMode: Text.WordWrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
                text: I18n.tr("Tai thỏ: nhóm giữa dính vào mép màn. Đảo: viên thuốc nổi. Chỉ bar ngang, không áp dụng khi bật khung quanh màn hay style Phẳng")
            }
            TilePicker {
                tileWidth: 170
                previewHeight: 44
                value: sc.get("island", "off")
                options: [{ value: "off", label: I18n.tr("Theo kiểu") }, { value: "notch", label: I18n.tr("Tai thỏ") }, { value: "island", label: I18n.tr("Đảo") }]
                preview: IslandPreview { mode: parent.optValue; width: parent.availWidth; height: parent.availHeight }
                onPicked: v => sc.put("island", v)
            }
            SettingRow {
                enabled: !sc.scoped && Island.islandOn; opacity: enabled ? 1 : 0.4
                icon: "animation"; title: I18n.tr("Hoạt động trên đảo")
                description: I18n.tr("Đảo / tai thỏ nở ra vài giây khi có thông báo, đổi bài, bắt đầu hay dừng ghi màn hình, cắm hay rút sạc; bấm để bỏ qua")
                CfgSwitch { key: "bar.islandActivity"; def: true }
            }
            StyledText { text: I18n.tr("Vị trí"); font.weight: Font.DemiBold; Layout.topMargin: Theme.spacing.small }
            // the dock's edge: picking it swaps the bar and the dock
            EdgePicker { which: "bar"; screen: sc.scope }
            Repeater {
                model: [{ key: "thickness", icon: "height", title: I18n.tr("Độ dày bar"), from: 20, to: 64, base: Theme.styleBar.height },
                        { key: "iconSize", icon: "format_size", title: I18n.tr("Cỡ icon trên bar"), from: 10, to: 28, base: Theme.styleBar.iconSize }]
                SettingRow {
                    required property var modelData
                    // (on a screen: its own value, else the common one; reset = back to the common value)
                    readonly property var own: sc.get(modelData.key, null)
                    icon: modelData.icon; title: modelData.title
                    description: own === null ? I18n.tr("Theo style") : I18n.tr("Style: ") + modelData.base + " px"
                    RowLayout {
                        spacing: Theme.spacing.small
                        IconButton {
                            visible: sc.scoped ? Config.screenHas("bar", sc.scope, modelData.key) : own !== null
                            icon: "restart_alt"
                            onClicked: sc.put(modelData.key, sc.scoped ? undefined : null)
                        }
                        ValueSlider {
                            from: modelData.from; to: modelData.to; stepSize: 1; suffix: " px"
                            value: own ?? modelData.base
                            onMoved: v => sc.put(modelData.key, Math.round(v))
                        }
                    }
                }
            }
            StyledText { text: I18n.tr("Kiểu workspace"); font.weight: Font.DemiBold; Layout.topMargin: Theme.spacing.small }
            TilePicker {
                tileWidth: 150
                previewHeight: 40
                value: sc.get("workspaces.face", "pills")
                options: [{ value: "pills", label: "Pills" }, { value: "sliding", label: I18n.tr("Trượt") }, { value: "numbers", label: I18n.tr("Số") },
                          { value: "dots", label: I18n.tr("Chấm") }, { value: "pacman", label: "Pacman" }, { value: "morph", label: "Morph" }, { value: "trace", label: "Trace" },
                          { value: "columns", label: I18n.tr("Cột") }, { value: "apps", label: I18n.tr("Icon app") }]
                preview: Workspaces { faceOverride: parent.optValue; vertical: false; screenName: Niri.focusedOutput ?? "" }
                onPicked: v => sc.put("workspaces.face", v)
            }
            SettingRow {
                icon: "filter_9_plus"; title: I18n.tr("Số workspace hiển thị"); description: I18n.tr("0 = tất cả")
                ValueSlider { from: 0; to: 10; stepSize: 1; value: sc.get("workspaces.count", 0); onMoved: v => sc.put("workspaces.count", Math.round(v)) }
            }
            SettingRow {
                icon: "music_note"; title: I18n.tr("Module nhạc: hiện tên bài")
                StyledSwitch { checked: sc.get("media.showTitle", true); onToggled: sc.put("media.showTitle", checked) }
            }
            SettingRow {
                enabled: sc.get("media.showTitle", true); opacity: enabled ? 1 : 0.4; icon: "width"; title: I18n.tr("Module nhạc: độ rộng tối đa của tên bài")
                ValueSlider { from: 80; to: 600; stepSize: 10; suffix: " px"; value: sc.get("media.maxWidth", 260); onMoved: v => sc.put("media.maxWidth", Math.round(v)) }
            }
            SettingRow {
                enabled: sc.get("media.showTitle", true) && Config.get("media.lyrics", true); opacity: enabled ? 1 : 0.4
                icon: "lyrics"; title: I18n.tr("Module nhạc: lời bài hát từng dòng")
                description: I18n.tr("Khi đang phát, thay tên bài bằng dòng lời đang hát (lrclib.net, cần bật lời bài hát ở Media)")
                StyledSwitch { checked: sc.get("media.lyrics", false); onToggled: sc.put("media.lyrics", checked) }
            }
            SettingRow {
                icon: "pause_circle"; title: I18n.tr("Module nhạc: ẩn khi tạm dừng")
                StyledSwitch { checked: sc.get("media.hideWhenIdle", false); onToggled: sc.put("media.hideWhenIdle", checked) }
            }
            SettingRow {
                icon: "graphic_eq"; title: I18n.tr("Module sóng nhạc: kiểu")
                Repeater {
                    model: [{ value: "centered", label: I18n.tr("Đối xứng") }, { value: "bars", label: I18n.tr("Cột") }, { value: "wave", label: I18n.tr("Sóng") }]
                    StyleSwatch {
                        required property var modelData
                        type: "visualiser"; value: modelData.value; label: modelData.label
                        selected: sc.get("visualiser.style", "centered") === modelData.value
                        onClicked: sc.put("visualiser.style", modelData.value)
                    }
                }
            }
            SettingRow {
                icon: "width"; title: I18n.tr("Module sóng nhạc: độ rộng")
                ValueSlider { from: 40; to: 400; stepSize: 10; suffix: " px"; value: sc.get("visualiser.width", 110); onMoved: v => sc.put("visualiser.width", Math.round(v)) }
            }
            // 6.6 taskbar (modules/bar/Taskbar.qml)
            SettingRow {
                icon: "view_list"; title: I18n.tr("Thanh tác vụ: cửa sổ hiện")
                description: I18n.tr("Mô-đun Thanh tác vụ: một nút mỗi cửa sổ; bấm giữa để đóng")
                Segmented {
                    options: [{ value: "workspace", label: I18n.tr("Workspace đang xem") }, { value: "output", label: I18n.tr("Màn này") }, { value: "all", label: I18n.tr("Tất cả") }]
                    value: sc.get("taskbar.scope", "workspace")
                    onPicked: v => sc.put("taskbar.scope", v)
                }
            }
            SettingRow {
                icon: "title"; title: I18n.tr("Thanh tác vụ: hiện tên cửa sổ"); description: I18n.tr("Chỉ trên bar ngang")
                StyledSwitch { checked: sc.get("taskbar.titles", true); onToggled: sc.put("taskbar.titles", checked) }
            }
            SettingRow {
                icon: "preview"; title: I18n.tr("Thanh tác vụ: xem trước cửa sổ khi rê")
                description: I18n.tr("Thay cho chú thích tên: cửa sổ mọc ra từ bar; Alt+Tab dùng ảnh gần nhất đã xem trước")
                CfgSwitch { key: "bar.taskbar.previews"; def: true }
            }
            SettingRow {
                icon: "width"; title: I18n.tr("Thanh tác vụ: độ rộng tối đa mỗi nút")
                ValueSlider { from: 80; to: 400; stepSize: 10; suffix: " px"; value: sc.get("taskbar.maxWidth", 160); onMoved: v => sc.put("taskbar.maxWidth", Math.round(v)) }
            }
            SettingRow {
                readonly property bool onBar: BM.SIDES.some(sd => (page.groups[sd] ?? []).includes("sysmon"))
                icon: "monitoring"; title: I18n.tr("Module tài nguyên")
                description: onBar ? I18n.tr("CPU, GPU, RAM, ổ đĩa… trên bar; không giữ mục nào = ẩn module")
                                   : I18n.tr("Module chưa có trên bar — thêm vào để thấy thay đổi")
                Chip { visible: !parent.onBar; text: I18n.tr("Thêm vào bar"); icon: "add"; onClicked: page.setGroup("right", (page.groups.right ?? []).concat(["sysmon"])) }
            }
            // the desktop "Tài nguyên" widget's editor: one row (the bar shows numbers, in this order)
            WidgetOptions {
                Layout.fillWidth: true; Layout.leftMargin: Theme.padding.large
                asWidget: false; flat: true
                hideKeys: ["layout", "iface", "card"]
                sel: ({ id: "bar-sysmon", type: "usage", options: { rows: [Sys.resourceList(sc.get("sysmon.items", ["cpu", "ram"]), ["cpu", "ram"])] } })
                onRowsSet: rows => sc.put("sysmon.items", rows.reduce((a, r) => a.concat(r), []))
            }
            SettingRow {
                icon: "warning"; title: I18n.tr("Module tài nguyên: ngưỡng cảnh báo")
                description: I18n.tr("Vượt ngưỡng thì mục đổi màu (cảnh báo / nghiêm trọng); nhiệt độ tính bằng °C, 0 = tắt. Ổ đĩa dùng ngưỡng ở Thông báo & nguồn")
            }
            Repeater {
                model: Sys.resourceList(sc.get("sysmon.items", ["cpu", "ram"]), ["cpu", "ram"]).filter(k => Th.KEYS.indexOf(k) >= 0)
                SettingRow {
                    id: lim
                    required property string modelData
                    readonly property bool temp: modelData === "temp" || modelData === "gputemp"
                    Layout.leftMargin: Theme.padding.large
                    icon: Sys.resourceRead(modelData, {}).icon
                    title: ({ cpu: "CPU", gpu: "GPU", ram: "RAM", vram: "VRAM", swap: "Swap", temp: I18n.tr("Nhiệt độ CPU"), gputemp: I18n.tr("Nhiệt độ GPU") })[modelData] ?? modelData
                    StyledText { text: I18n.tr("Cảnh báo"); size: "small"; color: Theme.colors.m3tertiary }
                    ValueSlider { from: 0; to: 100; stepSize: 1; suffix: lim.temp ? "°" : "%"; value: page.limits[lim.modelData].warn; onMoved: v => page.setLimit(lim.modelData, "warn", Math.round(v)) }
                    StyledText { text: I18n.tr("Nghiêm trọng"); size: "small"; color: Theme.colors.m3error }
                    ValueSlider { from: 0; to: 100; stepSize: 1; suffix: lim.temp ? "°" : "%"; value: page.limits[lim.modelData].crit; onMoved: v => page.setLimit(lim.modelData, "crit", Math.round(v)) }
                }
            }
            // 6.43: a small graph beside each item (lib/sparkline.js)
            SettingRow {
                icon: "show_chart"; title: I18n.tr("Module tài nguyên: đồ thị nhỏ")
                description: I18n.tr("Đường hoặc cột của khoảng 40 giây gần nhất, hoặc vòng theo mức hiện tại; mạng tính theo đỉnh của chính nó")
                Repeater {
                    model: [{ value: "off", label: I18n.tr("Chỉ số") }, { value: "line", label: I18n.tr("Đường") }, { value: "bar", label: I18n.tr("Cột") }, { value: "gauge", label: I18n.tr("Vòng") }]
                    StyleSwatch {
                        required property var modelData
                        type: "sparkline"; value: modelData.value; label: modelData.label
                        selected: sc.get("sysmon.graph", "off") === modelData.value
                        onClicked: sc.put("sysmon.graph", modelData.value)
                    }
                }
            }
            SettingRow {
                icon: "visibility"; title: I18n.tr("Hiện workspace trống")
                StyledSwitch { checked: sc.get("workspaces.showEmpty", true); onToggled: sc.put("workspaces.showEmpty", checked) }
            }
            // 6.92: a small window count on each workspace (not the apps / columns faces: they show the windows)
            SettingRow {
                icon: "filter_9_plus"; title: I18n.tr("Số cửa sổ trên mỗi workspace")
                description: I18n.tr("Chấm số nhỏ ở góc ô; kiểu Ứng dụng và Cột đã hiện cửa sổ nên không có")
                StyledSwitch { checked: sc.get("workspaces.windowCount", false); onToggled: sc.put("workspaces.windowCount", checked) }
            }
            // 6.93: the bar's sliders (slider-volume / -mic / -brightness / -kbd modules above)
            SettingRow {
                icon: "linear_scale"; title: I18n.tr("Độ dài thanh trượt trên bar")
                description: I18n.tr("Cho các mô-đun Thanh trượt âm lượng / micro / độ sáng / đèn bàn phím")
                ValueSlider { from: 40; to: 240; stepSize: 10; suffix: " px"; value: Config.get("bar.sliderLength", 90); onMoved: v => Config.set("bar.sliderLength", Math.round(v)) }
            }
            // 6.95: which buttons the "winctl" module shows (lib/winctl.js; order fixed, close last)
            SettingRow {
                icon: "select_window"; title: I18n.tr("Nút cửa sổ đang dùng")
                description: I18n.tr("Mô-đun Nút cửa sổ đang dùng: các nút nó hiện")
                Flow {
                    spacing: Theme.spacing.small
                    Repeater {
                        model: [{ id: "maximize", icon: "width_full", text: I18n.tr("Phóng to cột") }, { id: "float", icon: "picture_in_picture", text: I18n.tr("Nổi / xếp lại") },
                                { id: "fullscreen", icon: "fullscreen", text: I18n.tr("Toàn màn hình") }, { id: "close", icon: "close", text: I18n.tr("Đóng cửa sổ") }]
                        Chip {
                            required property var modelData
                            readonly property var cur: Config.get("bar.winctl", ({}))
                            text: modelData.text; icon: modelData.icon
                            selected: WC.buttons(cur).indexOf(modelData.id) >= 0
                            onClicked: { const o = Object.assign({}, cur); o[modelData.id] = !selected; Config.set("bar.winctl", o); }
                        }
                    }
                }
            }
            StyledText { text: I18n.tr("Kiểu đồng hồ"); font.weight: Font.DemiBold; Layout.topMargin: Theme.spacing.small }
            TilePicker {
                tileWidth: 200
                previewHeight: 40
                value: sc.get("clock.face", "digital")
                options: [{ value: "digital", label: I18n.tr("LCD 7 đoạn") }, { value: "rolling", label: I18n.tr("Số lăn") }, { value: "split", label: I18n.tr("Tách pill") },
                          { value: "material", label: "Material" }, { value: "calendar", label: I18n.tr("Lịch + giờ") }, { value: "default", label: I18n.tr("Mặc định") },
                          { value: "classic", label: I18n.tr("Cổ điển") }, { value: "stacked", label: I18n.tr("Xếp chồng") }, { value: "badge", label: I18n.tr("Huy hiệu") }]
                preview: Clock { faceOverride: parent.optValue; vertical: false; scale: Math.min(1, parent.availWidth / Math.max(1, implicitWidth)) }
                onPicked: v => sc.put("clock.face", v)
            }
            StyledText { text: I18n.tr("Kiểu ngày"); font.weight: Font.DemiBold; Layout.topMargin: Theme.spacing.small }
            TilePicker {
                tileWidth: 150
                previewHeight: 40
                value: D.canonical(Config.clockDateStyle(sc.scope))
                options: D.styles().map(p => ({ value: p.id, label: p.id === "custom" ? I18n.tr("Tự đặt") : p.pattern.replace(/'/g, "") }))
                preview: StyledText {
                    readonly property var p: D.preset(parent.optValue)
                    text: Theme.fmtDate(new Date(), p.pattern || sc.get("clock.dateFormat", "ddd, dd/MM"))
                    font.weight: Font.DemiBold
                    size: "larger"
                    color: Theme.colors.m3onSurface
                }
                onPicked: v => sc.put("clock.dateStyle", v)
            }
            SettingRow {
                visible: D.canonical(Config.clockDateStyle(sc.scope)) === "custom"
                icon: "edit_calendar"; title: I18n.tr("Ngày tự đặt"); description: I18n.tr("dddd = Thứ Hai · ddd = T2 · EEE = Thứ 2 · dd/MM · MMM = Th11 · 'chữ'")
                TextBox { boxWidth: 160; text: sc.get("clock.dateFormat", "ddd, dd/MM"); onCommitted: t => sc.put("clock.dateFormat", t || "ddd, dd/MM") }
            }
            SettingRow {
                enabled: !sc.scoped; opacity: enabled ? 1 : 0.4;
                icon: "timer"; title: I18n.tr("Định dạng giờ"); description: I18n.tr("Áp dụng cho mọi đồng hồ (bar, desktop, dashboard)")
                Segmented { options: [{ value: false, label: I18n.tr("24 giờ") }, { value: true, label: I18n.tr("12 giờ") }]; value: Theme.hour12; onPicked: v => Config.set("time.hour12", v) }
            }
            SettingRow {
                icon: "avg_pace"; title: I18n.tr("Hiện giây"); description: I18n.tr("Bar được vẽ lại mỗi giây — tốn thêm khoảng 2 % CPU")
                StyledSwitch { checked: sc.get("clock.seconds", false); onToggled: sc.put("clock.seconds", checked) }
            }
            SettingRow {
                icon: "calendar_today"; title: I18n.tr("Hiện ngày cạnh đồng hồ")
                StyledSwitch { checked: sc.get("clock.showDate", true); onToggled: sc.put("clock.showDate", checked) }
            }
            SettingRow {
                icon: "public"; title: I18n.tr("Đồng hồ thế giới"); description: I18n.tr("Rê chuột lên đồng hồ để xem giờ nơi khác · vd Asia/Tokyo, Europe/London=London")
                TextBox { boxWidth: 240; text: sc.get("clock.zones", ""); onCommitted: t => sc.put("clock.zones", t.trim()) }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Module" }
            StyledText { text: I18n.tr("Kéo chip để đổi chỗ hoặc chuyển sang nhóm khác · ✕ để bỏ"); size: "small"; color: Theme.colors.m3onSurfaceVariant }


            Repeater {
                // a vertical bar runs top / middle / bottom
                model: Theme.barVerticalFor(sc.scope)
                    ? [{ id: "left", label: I18n.tr("Trên") }, { id: "center", label: I18n.tr("Giữa") }, { id: "right", label: I18n.tr("Dưới") }]
                    : [{ id: "left", label: I18n.tr("Trái") }, { id: "center", label: I18n.tr("Giữa") }, { id: "right", label: I18n.tr("Phải") }]
                SettingRow {
                    id: grp
                    required property var modelData
                    icon: Theme.barVerticalFor(sc.scope)
                        ? (modelData.id === "left" ? "align_vertical_top" : modelData.id === "center" ? "align_vertical_center" : "align_vertical_bottom")
                        : (modelData.id === "left" ? "align_horizontal_left" : modelData.id === "center" ? "align_horizontal_center" : "align_horizontal_right")
                    title: modelData.label
                    Flow {
                        id: modFlow
                        Layout.preferredWidth: 560
                        spacing: Theme.spacing.small
                        Component.onCompleted: { const f = Object.assign({}, page.flows); f[grp.modelData.id] = modFlow; page.flows = f; }
                        Repeater {
                            model: page.groups[grp.modelData.id] ?? []
                            StyledRect {
                                id: chip
                                required property string modelData
                                readonly property string modId: modelData
                                readonly property bool dragging: page.dragId === modelData
                                visible: modelData !== "battery" || Battery.present      // (a desktop has none)
                                implicitWidth: r.implicitWidth + 20
                                implicitHeight: 34
                                radius: Theme.rounding.full
                                color: Theme.tint(Theme.colors.m3secondaryContainer)
                                opacity: dragging ? 0.35 : 1
                                RowLayout {
                                    id: r
                                    anchors.centerIn: parent
                                    spacing: 4
                                    MaterialIcon { icon: "drag_indicator"; font.pixelSize: 16; color: Theme.colors.m3onSecondaryContainer }
                                    StyledText { text: page.names[chip.modelData] ?? chip.modelData; size: "small"; color: Theme.colors.m3onSecondaryContainer }
                                    IconButton { icon: "close"; padding: 0; onClicked: page.setGroup(grp.modelData.id, (page.groups[grp.modelData.id] ?? []).filter(x => x !== chip.modelData)) }
                                }
                                DragHandler {
                                    target: null
                                    cursorShape: Qt.ClosedHandCursor
                                    // the page's Flickable must not take the drag over (it did on vertical
                                    // moves, dropping the chip half-way)
                                    grabPermissions: PointerHandler.TakeOverForbidden
                                    onActiveChanged: {
                                        if (active) { page.dragId = chip.modelData; page.dropSlot = null; }
                                        // after `canceled` (emitted right after this): a cancel clears the slot first
                                        else Qt.callLater(page.drop);
                                    }
                                    onCanceled: page.dropSlot = null
                                    onCentroidChanged: if (active) {
                                        page.dragPos = chip.mapToItem(page, centroid.position.x, centroid.position.y);
                                        page.dropSlot = page.slotAt(page.dragPos);
                                    }
                                }
                                HoverHandler { cursorShape: Qt.OpenHandCursor }
                            }
                        }
                        // modules not on the bar yet: one chip each
                        Repeater {
                            model: page.available.filter(a => !BM.SIDES.some(s => (page.groups[s] ?? []).includes(a)))
                            Chip {
                                required property string modelData
                                text: page.names[modelData] ?? modelData
                                icon: "add"
                                onClicked: page.setGroup(grp.modelData.id, (page.groups[grp.modelData.id] ?? []).concat([modelData]))
                            }
                        }
                    }
                }
            }

            // drag overlay: outside the page's layout (parented to the page's parent), drawn over it
            Item {
                parent: page.parent
                z: 100
                // insertion line where the dragged chip will land (one at a time; outside the layouts)
                Rectangle {
                    readonly property var f: page.dragId !== "" && page.dropSlot ? page.flows[page.dropSlot.side] : null
                    readonly property var m: f ? BM.dropMarker(page.chipsOf(f).map(c => ({ x: c.x, y: c.y, w: c.width, h: c.height })), page.dropSlot.idx, f.spacing) : null
                    readonly property point at: m ? f.mapToItem(page, m.x, m.y) : Qt.point(0, 0)
                    visible: !!m
                    z: 99
                    x: page.x + at.x - 1.5
                    y: page.y + at.y
                    width: 3
                    height: m ? m.h : 0
                    radius: 1.5
                    color: Theme.colors.m3primary
                }

                // ghost following the pointer while dragging (outside the layout: parented to the page's parent)
                StyledRect {
                    visible: page.dragId !== ""
                    z: 100
                    // beside the pointer, not over it: the insertion line under the pointer stays visible
                    x: page.x + page.dragPos.x + 14
                    y: page.y + page.dragPos.y - height - 6
                    opacity: 0.9
                    implicitWidth: gl.implicitWidth + 24
                    implicitHeight: 34
                    radius: Theme.rounding.full
                    color: Theme.colors.m3primary
                    StyledText { id: gl; anchors.centerIn: parent; text: page.names[page.dragId] ?? page.dragId; size: "small"; font.weight: Font.Bold; color: Theme.colors.m3onPrimary }
                }
            }

            // 6.46: what the "theme" chip scrolls through — palettes (with their colours) and saved presets
            SettingRow {
                icon: "palette"; title: I18n.tr("Danh sách cuộn của chip đổi giao diện")
                description: I18n.tr("Bấm để thêm / bỏ; không chọn gì = mọi bảng màu có sẵn")
                Flow {
                    Layout.preferredWidth: 460
                    spacing: Theme.spacing.small
                    Repeater {
                        model: Pal.presetNames().map(n => "palette:" + n).concat(Presets.list.map(p => "preset:" + String(p.file).split("/").pop()))
                        // a palette: a little card in its own colours; a saved preset: a chip
                        StyledRect {
                            id: lk
                            required property string modelData
                            readonly property var pk: Config.get("bar.theme.items", [])
                            readonly property bool on: pk.indexOf(modelData) >= 0
                            readonly property bool isPal: modelData.startsWith("palette:")
                            readonly property string pid: modelData.slice(modelData.indexOf(":") + 1)
                            readonly property var sw: isPal ? Pal.presetSwatch(pid, Theme.mode, Theme.userThemes) : []
                            implicitWidth: lkRow.implicitWidth + Theme.padding.large * 2
                            implicitHeight: 34
                            radius: Theme.rounding.full
                            color: isPal ? sw[0] : (on ? Theme.tint(Theme.colors.m3secondaryContainer) : "transparent")
                            border.width: on ? 2 : 1
                            border.color: on ? Theme.colors.m3primary : Theme.colors.m3outlineVariant
                            RowLayout {
                                id: lkRow
                                anchors.centerIn: parent
                                spacing: Theme.spacing.small
                                MaterialIcon { visible: lk.on; icon: "check"; font.pixelSize: Theme.fontSize.normal; color: lk.isPal ? lk.sw[2] : Theme.colors.m3onSecondaryContainer }
                                MaterialIcon { visible: !lk.isPal; icon: "bookmark"; font.pixelSize: Theme.fontSize.normal; color: Theme.colors.m3onSurfaceVariant }
                                Repeater {
                                    model: lk.isPal ? lk.sw.slice(2, 5) : []
                                    Rectangle { required property string modelData; implicitWidth: 10; implicitHeight: 10; radius: 5; color: modelData }
                                }
                                StyledText {
                                    text: lk.isPal ? Pal.presetLabel(lk.pid, Theme.userThemes) : (Presets.list.find(p => String(p.file).split("/").pop() === lk.pid)?.name ?? lk.pid)
                                    color: lk.isPal ? lk.sw[1] : Theme.colors.m3onSurface
                                    size: "small"
                                }
                            }
                            StateLayer { onActivated: Config.set("bar.theme.items", lk.on ? lk.pk.filter(x => x !== lk.modelData) : lk.pk.concat([lk.modelData])) }
                        }
                    }
                }
            }

            // the dashboard's Performance tab: which gauges / graph lines it shows (lib/sysinfo.js PERF_SOURCES)
            // custom modules (5.43): an icon + the first line a command prints; added to the bar above like
            // any module. Commands run as you; never copied into or out of a preset.
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Mô-đun tuỳ biến" }
            StyledText {
                Layout.fillWidth: true
                wrapMode: Text.Wrap
                text: I18n.tr("Một icon và dòng đầu lệnh in ra. Lệnh chạy lúc mở shell và sau mỗi lần bấm; chỉ chạy định kỳ khi bạn đặt chu kỳ; tối đa 10 giây mỗi lần. Không bao giờ nằm trong cấu hình đã lưu (preset)")
                size: "small"; color: Theme.colors.m3onSurfaceVariant
            }
            StyledText {
                Layout.fillWidth: true
                wrapMode: Text.Wrap
                text: I18n.tr("Lệnh cũng có thể in JSON một dòng: {\"text\", \"tooltip\", \"alt\" (tên icon), \"class\" (warning / critical = tô nổi), \"percentage\" (vạch dưới chip)}")
                size: "small"; color: Theme.colors.m3onSurfaceVariant
            }
            // (a model of the count, each card reading its entry: a model of the list rebuilt every card on each
            // save — the field clicked next was gone before it was typed in, an open icon picker closed; 6.65)
            Repeater {
                model: page.custom.length
                StyledRect {
                    id: cm
                    required property int index
                    readonly property var modelData: page.custom[index] ?? page.blankCustom
                    property bool picking: false   // the icon picker below is open
                    Layout.fillWidth: true
                    implicitHeight: cmCol.implicitHeight + 2 * Theme.padding.normal
                    radius: Theme.rounding.normal
                    color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
                    ColumnLayout {
                        id: cmCol
                        anchors.fill: parent
                        anchors.margins: Theme.padding.normal
                        spacing: Theme.spacing.small
                        RowLayout {
                            Layout.fillWidth: true
                            // the icon: tap to browse every icon (5.86) — no need to know its name
                            IconButton {
                                icon: cm.modelData.icon
                                type: cm.picking ? "filled" : "tonal"
                                tooltip: I18n.tr("Chọn icon")
                                onClicked: cm.picking = !cm.picking
                            }
                            Chip { text: cm.modelData.icon; icon: cm.picking ? "expand_less" : "expand_more"; maxWidth: 220; onClicked: cm.picking = !cm.picking }
                            TextBox { boxWidth: 160; placeholder: I18n.tr("Nhãn (tuỳ chọn)"); text: cm.modelData.label; onCommitted: t => page.editCustom(cm.index, "label", t) }
                            Item { Layout.fillWidth: true }
                            IconButton { icon: "delete"; tooltip: I18n.tr("Xoá"); onClicked: page.setCustom(page.custom.filter((m, i) => i !== cm.index)) }
                        }
                        Loader {
                            Layout.fillWidth: true
                            active: cm.picking
                            visible: active
                            sourceComponent: IconPicker {
                                value: cm.modelData.icon
                                onPicked: n => { page.editCustom(cm.index, "icon", n); cm.picking = false; }
                            }
                        }
                        SettingRow {
                            icon: "terminal"; title: I18n.tr("Lệnh")
                            TextBox { boxWidth: 360; placeholder: "sensors | grep -m1 Tctl"; text: cm.modelData.command; onCommitted: t => page.editCustom(cm.index, "command", t) }
                        }
                        SettingRow {
                            icon: "ads_click"; title: I18n.tr("Lệnh khi bấm (tuỳ chọn)")
                            TextBox { boxWidth: 360; placeholder: "kitty -e btop"; text: cm.modelData.click; onCommitted: t => page.editCustom(cm.index, "click", t) }
                        }
                        SettingRow {
                            icon: "update"; title: I18n.tr("Lệnh khi nội dung đổi (tuỳ chọn)")
                            description: I18n.tr("Kèm SELL_TEXT, SELL_PERCENTAGE")
                            TextBox { boxWidth: 360; placeholder: "notify-send \"$SELL_TEXT\""; text: cm.modelData.onUpdate; onCommitted: t => page.editCustom(cm.index, "onUpdate", t) }
                        }
                        SettingRow {
                            icon: "schedule"; title: I18n.tr("Chạy lại mỗi")
                            description: cm.modelData.interval > 0 ? "" : I18n.tr("0 = chỉ lúc mở shell và khi bấm")
                            enabled: !cm.modelData.stream
                            ValueSlider { from: 0; to: 3600; stepSize: 5; suffix: I18n.tr(" giây"); value: cm.modelData.interval; onMoved: v => page.editCustom(cm.index, "interval", Math.round(v)) }
                        }
                        // 6.43.1: a small graph of the "percentage" the command prints
                        SettingRow {
                            icon: "show_chart"; title: I18n.tr("Đồ thị nhỏ")
                            description: I18n.tr("Theo \"percentage\" lệnh in ra (JSON); không có thì vạch dưới chip")
                            Repeater {
                                model: [{ value: "off", label: I18n.tr("Vạch") }, { value: "line", label: I18n.tr("Đường") }, { value: "bar", label: I18n.tr("Cột") }, { value: "gauge", label: I18n.tr("Vòng") }]
                                StyleSwatch {
                                    required property var modelData
                                    type: "sparkline"; value: modelData.value; label: modelData.label
                                    selected: cm.modelData.graph === modelData.value
                                    onClicked: page.editCustom(cm.index, "graph", modelData.value)
                                }
                            }
                        }
                        SettingRow {
                            icon: "stream"; title: I18n.tr("Lệnh chạy liên tục")
                            description: I18n.tr("Mỗi dòng lệnh in ra là chữ mới (vd. một vòng lặp có sleep)")
                            StyledSwitch { checked: cm.modelData.stream; onToggled: page.editCustom(cm.index, "stream", checked) }
                        }
                        // 6.87.1: a stream that ended starts again after this long (0 = it stays ended)
                        SettingRow {
                            icon: "restart_alt"; title: I18n.tr("Chạy lại khi lệnh liên tục dừng sau")
                            description: cm.modelData.restart > 0 ? "" : I18n.tr("0 = không tự chạy lại (chỉ khi làm mới)")
                            enabled: cm.modelData.stream
                            ValueSlider { from: 0; to: 600; stepSize: 1; suffix: I18n.tr(" giây"); value: cm.modelData.restart; onMoved: v => page.editCustom(cm.index, "restart", Math.round(v)) }
                        }
                        // 6.87.2: run condition — the command runs only when this one succeeds; else the module is hidden
                        SettingRow {
                            icon: "rule"; title: I18n.tr("Chỉ chạy khi (tuỳ chọn)")
                            description: I18n.tr("Lệnh này thành công (mã thoát 0) thì mới chạy lệnh chính; không thì ẩn mô-đun")
                            TextBox { boxWidth: 360; placeholder: "pgrep -x mpd"; text: cm.modelData.runIf; onCommitted: t => page.editCustom(cm.index, "runIf", t) }
                        }
                        SettingRow {
                            icon: "visibility_off"; title: I18n.tr("Ẩn khi lệnh không in gì")
                            StyledSwitch { checked: cm.modelData.hideEmpty; onToggled: page.editCustom(cm.index, "hideEmpty", checked) }
                        }
                        // 6.87.1: refreshed from a script: qs -c hoangducdt ipc call custom refreshSignal N
                        SettingRow {
                            icon: "notifications_active"; title: I18n.tr("Số tín hiệu làm mới")
                            description: cm.modelData.signal > 0
                                ? "qs -c hoangducdt ipc call custom refreshSignal " + cm.modelData.signal
                                : I18n.tr("0 = không dùng; vẫn làm mới được bằng: ") + "qs -c hoangducdt ipc call custom refresh " + cm.modelData.id
                            ValueSlider { from: 0; to: 64; stepSize: 1; value: cm.modelData.signal; onMoved: v => page.editCustom(cm.index, "signal", Math.round(v)) }
                        }
                    }
                }
            }
            Chip {
                text: I18n.tr("Thêm mô-đun")
                icon: "add"
                onClicked: page.setCustom(page.custom.concat([{ id: CM.newId(page.custom), icon: "terminal", label: "", command: "date +%H:%M", click: "", interval: 60, stream: false, graph: "off" }]))
            }

            // 6.57: the user's own mouse actions on any module (bar.actions, lib/baractions.js; modules/bar/BarActionArea.qml)
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Hành động chuột" }
            SettingRow {
                icon: "mouse"; title: I18n.tr("Module")
                description: I18n.tr("Chọn module trên bar để đặt lệnh riêng cho bấm / cuộn; ô trống = giữ hành động sẵn có")
                Flow {
                    Layout.preferredWidth: 460
                    spacing: Theme.spacing.small
                    Repeater {
                        model: page.placed
                        Chip {
                            required property string modelData
                            text: page.names[modelData] ?? modelData
                            maxWidth: 200
                            selected: page.actMod === modelData
                            badge: Object.keys(BA.of(page.barActions, modelData)).length
                            onClicked: page.actMod = page.actMod === modelData ? "" : modelData
                        }
                    }
                }
            }
            Repeater {
                model: page.actMod ? [
                    { slot: "left", icon: "left_click", title: I18n.tr("Bấm trái") },
                    { slot: "right", icon: "right_click", title: I18n.tr("Bấm phải") },
                    { slot: "middle", icon: "mouse", title: I18n.tr("Bấm giữa") },
                    { slot: "scrollUp", icon: "keyboard_arrow_up", title: I18n.tr("Cuộn lên") },
                    { slot: "scrollDown", icon: "keyboard_arrow_down", title: I18n.tr("Cuộn xuống") }
                ] : []
                SettingRow {
                    id: actRow
                    required property var modelData
                    icon: modelData.icon; title: modelData.title
                    InputPill {
                        id: actField
                        implicitWidth: 300; implicitHeight: 36; fontSize: Theme.fontSize.normal
                        placeholder: I18n.tr("Lệnh sh · trống = mặc định của module")
                        text: (page.barActions[page.actMod] ?? {})[actRow.modelData.slot] ?? ""
                    }
                    Connections {
                        target: actField.field
                        function onEditingFinished(): void {
                            if (((page.barActions[page.actMod] ?? {})[actRow.modelData.slot] ?? "") === actField.text) return;
                            Config.set("bar.actions", BA.set(page.barActions, page.actMod, actRow.modelData.slot, actField.text));
                        }
                    }
                }
            }
            SettingRow {
                visible: page.actMod !== ""
                icon: "menu"; title: I18n.tr("Menu bấm phải")
                description: I18n.tr("Danh sách lệnh hiện khi bấm phải module (khi ô Bấm phải để trống); bỏ trống lệnh = xoá mục")
                Chip {
                    text: I18n.tr("Thêm mục")
                    icon: "add"
                    enabled: page.actMenu.length < BA.MENU_MAX
                    onClicked: Config.set("bar.actions", BA.setMenu(page.barActions, page.actMod, page.actMenu.concat([{ label: I18n.tr("Ngày giờ"), cmd: "notify-send \"$(date)\"" }])))
                }
            }
            Repeater {
                model: page.actMod ? page.actMenu.length : 0     // (a count: see the custom modules above)
                RowLayout {
                    id: menuRow
                    required property int index
                    readonly property var modelData: page.actMenu[index] ?? ({ label: "", cmd: "" })
                    Layout.fillWidth: true
                    Layout.leftMargin: Theme.padding.large * 2
                    spacing: Theme.spacing.small
                    // one field changed → the whole list written again (an emptied command drops the entry)
                    function put(key: string, v: string): void {
                        if ((menuRow.modelData[key] ?? "") === v) return;
                        const l = page.actMenu.map((e, i) => i === menuRow.index ? Object.assign({}, e, { [key]: v }) : e);
                        Config.set("bar.actions", BA.setMenu(page.barActions, page.actMod, l));
                    }
                    InputPill {
                        id: menuLabel
                        implicitWidth: 160; implicitHeight: 36; fontSize: Theme.fontSize.normal
                        placeholder: I18n.tr("Tên")
                        text: menuRow.modelData.label
                    }
                    Connections { target: menuLabel.field; function onEditingFinished(): void { menuRow.put("label", menuLabel.text); } }
                    InputPill {
                        id: menuCmd
                        Layout.fillWidth: true
                        implicitHeight: 36; fontSize: Theme.fontSize.normal
                        placeholder: I18n.tr("Lệnh sh")
                        text: menuRow.modelData.cmd
                    }
                    Connections { target: menuCmd.field; function onEditingFinished(): void { menuRow.put("cmd", menuCmd.text); } }
                    IconButton {
                        icon: "delete"; padding: 4
                        onClicked: Config.set("bar.actions", BA.setMenu(page.barActions, page.actMod, page.actMenu.filter((e, i) => i !== menuRow.index)))
                    }
                }
            }

            // 6.42: drawers — a button on the bar with other modules behind it
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Ngăn kéo" }
            StyledText {
                Layout.fillWidth: true
                wrapMode: Text.Wrap
                text: I18n.tr("Một nút trên bar giữ các mô-đun khác: bấm (hoặc rê chuột, nếu bật) để mở. Đặt ngăn kéo lên bar ở phần Mô-đun phía trên như mọi mô-đun khác")
                size: "small"; color: Theme.colors.m3onSurfaceVariant
            }
            Repeater {
                model: page.drawers
                StyledRect {
                    id: dw
                    required property var modelData
                    property bool picking: false
                    Layout.fillWidth: true
                    implicitHeight: dwCol.implicitHeight + 2 * Theme.padding.normal
                    radius: Theme.rounding.normal
                    color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
                    ColumnLayout {
                        id: dwCol
                        anchors.fill: parent
                        anchors.margins: Theme.padding.normal
                        spacing: Theme.spacing.small
                        RowLayout {
                            Layout.fillWidth: true
                            IconButton { icon: dw.modelData.icon; type: dw.picking ? "filled" : "tonal"; tooltip: I18n.tr("Chọn icon"); onClicked: dw.picking = !dw.picking }
                            StyledText { text: page.names[dw.modelData.id] ?? dw.modelData.id; font.weight: Font.DemiBold }
                            Item { Layout.fillWidth: true }
                            StyledText { text: I18n.tr("Mở sẵn"); size: "small" }
                            StyledSwitch { checked: dw.modelData.open; onToggled: page.editDrawer(dw.modelData.id, "open", checked) }
                            StyledText { text: I18n.tr("Rê chuột để mở"); size: "small" }
                            StyledSwitch { checked: dw.modelData.hover; onToggled: page.editDrawer(dw.modelData.id, "hover", checked) }
                            IconButton {
                                icon: "delete"; tooltip: I18n.tr("Xoá")
                                onClicked: { const r = BD.remove(page.drawers, page.groups, dw.modelData.id); sc.put("modules", r.groups); page.setDrawers(r.drawers); }
                            }
                        }
                        Loader {
                            Layout.fillWidth: true
                            active: dw.picking
                            visible: active
                            sourceComponent: IconPicker { value: dw.modelData.icon; onPicked: n => { page.editDrawer(dw.modelData.id, "icon", n); dw.picking = false; } }
                        }
                        Flow {
                            Layout.fillWidth: true
                            spacing: Theme.spacing.small
                            // in this drawer: tap to take out (back to the "add" chips)
                            Repeater {
                                model: dw.modelData.modules
                                Chip {
                                    required property string modelData
                                    text: page.names[modelData] ?? modelData
                                    icon: "close"
                                    selected: true
                                    onClicked: page.setDrawers(BD.removeModule(page.drawers, dw.modelData.id, modelData))
                                }
                            }
                            // any other module: tap to move it in (off the bar / out of another drawer)
                            Repeater {
                                model: page.modulePool.filter(m => dw.modelData.modules.indexOf(m) < 0)
                                Chip {
                                    required property string modelData
                                    text: page.names[modelData] ?? modelData
                                    icon: "add"
                                    onClicked: { const r = BD.addModule(page.drawers, page.groups, dw.modelData.id, modelData); sc.put("modules", r.groups); page.setDrawers(r.drawers); }
                                }
                            }
                        }
                    }
                }
            }
            Chip {
                visible: page.drawers.length < BD.MAX
                text: I18n.tr("Thêm ngăn kéo")
                icon: "add"
                onClicked: {
                    const id = BD.newId(page.drawers);
                    page.setDrawers(page.drawers.concat([{ id, icon: "more_horiz", modules: [], open: true, hover: false }]));
                    page.setGroup("right", (page.groups.right ?? []).concat([id]));
                }
            }

            // 6.19: tray icons — order, which wait behind "…", the ones an app marks passive
            SectionTitle { text: "Khay hệ thống" }
            SettingRow {
                icon: "visibility"; title: I18n.tr("Hiện icon ở chế độ nghỉ"); description: I18n.tr("App tự đánh dấu là không quan trọng lúc này (đồng bộ xong, không có gì mới)")
                CfgSwitch { key: "bar.tray.showPassive"; def: true }
            }
            SettingRow {
                icon: "low_priority"; title: I18n.tr("Thứ tự và icon ẩn sau nút …"); description: I18n.tr("Mũi tên đổi thứ tự; tắt công tắc để icon chỉ hiện khi bấm nút … trên bar")
            }
            TrayOrderEditor { Layout.fillWidth: true; Layout.leftMargin: Theme.padding.large }

            SectionTitle { text: "Bảng điều khiển · Hiệu năng" }
            SettingRow {
                icon: "monitoring"; title: I18n.tr("Tài nguyên trên tab Hiệu năng")
                description: I18n.tr("Như widget Tài nguyên trên desktop: kéo chip để xếp hàng và thứ tự, bấm một chip để chọn kiểu hoặc ổ đĩa của nó; đồ thị 2 phút vẽ các mục đã chọn")
            }
            WidgetOptions {
                Layout.fillWidth: true; Layout.leftMargin: Theme.padding.large
                asWidget: false
                hideKeys: ["card"]
                sel: ({ id: "dashboard-perf", type: "usage", options: Sys.perfOptions(Config.get("dashboard.perf", ({}))) })
                onRowsSet: rows => Config.set("dashboard.perf.rows", rows)
                onOptionSet: (key, value) => Config.set("dashboard.perf." + key, value)
            }
        }
    }
}
