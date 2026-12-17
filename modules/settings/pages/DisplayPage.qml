import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.config
import qs.theme
import qs.services
import qs.components
import Quickshell.Widgets
import ".."
import "../../../lib/outputs.js" as Out

ColumnLayout {
    id: page

    readonly property var outputs: DisplayProfiles.raw   // niri msg --json outputs (read by DisplayProfiles)
    property var edits: ({})         // name → { mode, scale, x, y, vrr }
    readonly property string kdlFile: Paths.configHome + "/niri/sell-outputs.kdl"

    function editOf(name: string): var {
        const o = outputs[name];
        const cur = o.modes[o.current_mode ?? 0] ?? o.modes[0];
        return Object.assign({ name, mode: Out.modeString(cur), scale: o.logical?.scale ?? 1, x: o.logical?.x ?? 0, y: o.logical?.y ?? 0, vrr: o.vrr_enabled ?? false }, edits[name] ?? {});
    }
    function setEdit(name: string, key: string, value: var): void {
        const e = Object.assign({}, edits);
        e[name] = Object.assign({}, editOf(name));
        e[name][key] = value;
        edits = e;
    }
    // Apply live via niri IPC and persist to sell-outputs.kdl (include it from niri config to keep it).
    function apply(): void {
        // Only edited outputs get live IPC (no needless modesets). A monitor off now (the switch below or a
        // display profile, both niri IPC) keeps what the file had for it — never written as off (audit 5 R1#2).
        const all = Object.keys(outputs).map(n => outputs[n].logical ? editOf(n) : { name: n, keep: true });
        for (const e of all.filter(x => !x.keep && edits[x.name])) {
            Quickshell.execDetached(["niri", "msg", "output", e.name, "mode", e.mode]);
            Quickshell.execDetached(["niri", "msg", "output", e.name, "scale", String(e.scale)]);
            Quickshell.execDetached(["niri", "msg", "output", e.name, "position", "set", String(e.x), String(e.y)]);
            Quickshell.execDetached(["niri", "msg", "output", e.name, "vrr", e.vrr ? "on" : "off"]);
        }
        // saved by make / model / serial (a dock or hub may rename the port), keeping the monitors
        // that aren't connected now as they were
        kdl.setText(Out.toKdl(all.map(e => Object.assign({}, e, { port: e.name, name: Out.outputId(Object.assign({ name: e.name }, outputs[e.name] ?? {}), Object.keys(outputs).map(p => Object.assign({ name: p }, outputs[p]))) })), kdl.text()));
        edits = {};
        // re-read once niri has it; the profile of this set of monitors, if any, takes the new layout
        // (else it would undo it at the next start — audit 5 R1#6, R3#1)
        resave = DisplayProfiles.saved;
        relist.restart();
    }
    property bool resave: false

    // turn a monitor on/off now (niri IPC, not written to the file) — e.g. the built-in screen off
    // before saving a docked profile below; the last monitor that is on cannot be turned off
    function setPower(name: string, on: bool): void {
        if (!on && Object.keys(outputs).filter(n => n !== name && outputs[n].logical).length === 0) return;
        Quickshell.execDetached(["niri", "msg", "output", name, on ? "on" : "off"]);
        relist.restart();
    }
    Timer {
        id: relist; interval: 800
        onTriggered: {
            if (page.resave) DisplayProfiles.save(); else DisplayProfiles.refresh();
            page.resave = false;
        }
    }

    spacing: Theme.spacing.small

    Component.onCompleted: DisplayProfiles.refresh()
    FileView { id: kdl; path: page.kdlFile; printErrors: false; atomicWrites: true; blockLoading: true }

    SectionTitle { text: "Màn hình" }

    // Arrangement: drag the screens; on release they snap flush to each other (no gaps or
    // overlaps) and the layout is normalised to 0,0. "Áp dụng" below sends it to niri.
    readonly property var names: Object.keys(outputs).filter(n => outputs[n].logical)
    readonly property var rects: names.map(n => { const e = editOf(n); const z = Out.logicalSize(e.mode, e.scale); return { x: e.x, y: e.y, w: z.w, h: z.h }; })
    function dropScreen(i: int, nx: real, ny: real): void {
        const rs = rects.map((r, j) => j === i ? Object.assign({}, r, { x: nx, y: ny }) : r);
        const out = Out.snapLayout(rs, i);
        const e = Object.assign({}, edits);
        names.forEach((n, j) => {
            if (out[j].x !== rects[j].x || out[j].y !== rects[j].y)
                e[n] = Object.assign({}, editOf(n), { x: out[j].x, y: out[j].y });
        });
        edits = e;
    }
    StyledRect {
        id: arr
        visible: page.names.length > 0
        Layout.fillWidth: true
        // tall enough for the layout's real proportions (stacked screens get more room)
        Layout.preferredHeight: Math.max(230, Math.min(460, (width - 80) * totH / totW + 90))
        radius: Theme.rounding.large
        color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
        readonly property real totW: Math.max(1, ...page.rects.map(r => r.x + r.w))
        readonly property real totH: Math.max(1, ...page.rects.map(r => r.y + r.h))
        readonly property real k: Math.min((width - 80) / totW, (height - 90) / totH)
        readonly property real ox: (width - totW * k) / 2
        readonly property real oy: 34 + (height - 34 - 12 - totH * k) / 2
        StyledText { x: 12; y: 10; text: I18n.tr("Kéo để sắp xếp · thả gần màn hình khác sẽ tự dính cạnh · bấm Áp dụng ở dưới để lưu"); size: "small"; color: Theme.colors.m3onSurfaceVariant }
        Repeater {
            model: page.names
            Item {
                id: mon
                required property string modelData
                required property int index
                readonly property var r: page.rects[index] ?? { x: 0, y: 0, w: 1, h: 1 }
                readonly property var o: page.outputs[modelData] ?? ({})
                readonly property real inch: o.physical_size ? Math.round(Math.hypot(o.physical_size[0], o.physical_size[1]) / 25.4) : 0
                property real dx: 0
                property real dy: 0
                readonly property bool focused: Niri.workspaces.some(w => w.output === modelData && w.is_focused)
                readonly property string wall: Wallpaper.currentFor(modelData)
                x: arr.ox + r.x * arr.k + dx
                y: arr.oy + r.y * arr.k + dy
                width: r.w * arr.k
                height: r.h * arr.k
                z: drag.active ? 2 : 1
                // bezel + live wallpaper of that screen
                StyledRect {
                    id: bezel
                    anchors.fill: parent
                    anchors.margins: 2
                    radius: 6
                    color: "#111"
                    border.width: drag.active || mon.focused ? 2 : 1
                    border.color: drag.active ? Theme.colors.m3primary : mon.focused ? Qt.alpha(Theme.colors.m3primary, 0.8) : Qt.alpha(Theme.colors.m3onSurface, 0.3)
                    ClippingRectangle {
                        anchors.fill: parent
                        anchors.margins: 4
                        radius: 3
                        color: Theme.colors.m3surfaceContainer
                        // the screen's wallpaper; videos play (small preview copy)
                        VideoClipPreview {
                            anchors.fill: parent
                            radius: 0
                            color: "transparent"
                            path: mon.wall
                            opacity: drag.active ? 0.6 : 1
                        }
                        Rectangle { anchors.fill: parent; color: Qt.alpha("#000000", 0.35) }
                        ColumnLayout {
                            anchors.centerIn: parent
                            spacing: 0
                            StyledText { Layout.alignment: Qt.AlignHCenter; text: mon.modelData + (mon.inch ? "  ·  " + mon.inch + "\"" : ""); font.weight: Font.Bold; color: "white" }
                            StyledText { Layout.alignment: Qt.AlignHCenter; text: mon.r.w + "×" + mon.r.h + "  ·  " + mon.r.x + ", " + mon.r.y; size: "small"; color: Qt.alpha("white", 0.85) }
                        }
                    }
                }
                DragHandler {
                    id: drag
                    target: null
                    cursorShape: Qt.ClosedHandCursor
                    onTranslationChanged: { mon.dx = translation.x; mon.dy = translation.y; }
                    onActiveChanged: if (!active) {
                        page.dropScreen(mon.index, mon.r.x + mon.dx / arr.k, mon.r.y + mon.dy / arr.k);
                        mon.dx = 0; mon.dy = 0;
                    }
                }
                HoverHandler { cursorShape: Qt.OpenHandCursor }
            }
        }
    }

    // one tab per screen (side by side instead of one long column)
    SettingTabs {
        tabs: Object.keys(page.outputs).map(n => ({ label: n + " · " + ((page.outputs[n].make ?? "") + " " + (page.outputs[n].model ?? "")).trim(), icon: page.outputs[n].logical ? "monitor" : "desktop_access_disabled" }))
    Repeater {
        model: Object.keys(page.outputs)
        ColumnLayout {
            id: out
            required property string modelData
            readonly property var o: page.outputs[modelData]
            readonly property var e: page.editOf(modelData)
            Layout.fillWidth: true
            spacing: Theme.spacing.small

            SettingRow {
                icon: "power_settings_new"; title: I18n.tr("Bật màn này")
                description: I18n.tr("Áp ngay, không ghi vào tệp — màn cuối cùng đang bật không tắt được")
                // (the only monitor on: locked — turning it off would leave no screen)
                StyledSwitch { enabled: !out.o.logical || page.names.length > 1; checked: !!out.o.logical; onToggled: page.setPower(out.modelData, checked) }
            }
            SettingRow {
                visible: !!out.o.logical
                icon: "aspect_ratio"; title: I18n.tr("Độ phân giải & tần số quét")
                description: out.modelData + " — " + (out.o.make ?? "") + " " + (out.o.model ?? "")
                // resolution, then the refresh rates that resolution offers (picks the fastest on a new resolution)
                ColumnLayout {
                    id: modePick
                    // (no preferredWidth: 1 — SettingRow then saw a 1 px control and kept the chips in a
                    // sliver beside the title, one per line past the edge; their own width puts them under it)
                    Layout.fillWidth: true
                    readonly property var all: out.o.modes.map(Out.modeString)
                    readonly property string res: String(out.e.mode || "").split("@")[0]
                    readonly property var resList: all.map(m => m.split("@")[0]).filter((r, i, a) => a.indexOf(r) === i)
                    // (niri can list the same mode twice: one chip each)
                    readonly property var rates: all.filter((m, i) => m.split("@")[0] === res && all.indexOf(m) === i)
                    ChipPicker {
                        options: modePick.resList.map(r => ({ value: r, label: r.replace("x", "×"), icon: "aspect_ratio" }))
                        value: modePick.res
                        onPicked: r => {
                            const best = modePick.all.filter(m => m.split("@")[0] === r).sort((a, b) => parseFloat(b.split("@")[1]) - parseFloat(a.split("@")[1]))[0];
                            if (best) page.setEdit(out.modelData, "mode", best);
                        }
                    }
                    ChipPicker {
                        // whole hertz, or two decimals where that would look the same (59.94 / 60.00)
                        options: modePick.rates.map(m => {
                            const hz = parseFloat(m.split("@")[1]);
                            const twin = modePick.rates.some(o => o !== m && Math.round(parseFloat(o.split("@")[1])) === Math.round(hz));
                            return { value: m, label: (twin ? hz.toFixed(2) : Math.round(hz)) + " Hz", icon: "speed" };
                        })
                        value: out.e.mode
                        onPicked: m => page.setEdit(out.modelData, "mode", m)
                    }
                }
            }
            SettingRow {
                icon: "zoom_in"; title: I18n.tr("Tỉ lệ (scale)")
                Segmented { options: Out.scaleOptions(out.e.scale); value: out.e.scale; onPicked: v => page.setEdit(out.modelData, "scale", v) }
            }
            SettingRow {
                icon: "open_with"; title: I18n.tr("Vị trí"); description: I18n.tr("Toạ độ logic (px)")
                StyledText { text: "x"; size: "small" }
                TextBox { boxWidth: 90; text: out.e.x; onCommitted: t => page.setEdit(out.modelData, "x", parseInt(t) || 0) }
                StyledText { text: "y"; size: "small" }
                TextBox { boxWidth: 90; text: out.e.y; onCommitted: t => page.setEdit(out.modelData, "y", parseInt(t) || 0) }
            }
            SettingRow {
                visible: out.o.vrr_supported ?? false
                icon: "sync"; title: I18n.tr("Tần số quét thay đổi (VRR)")
                StyledSwitch { checked: out.e.vrr; onToggled: page.setEdit(out.modelData, "vrr", checked) }
            }
            SettingRow {
                visible: Brightness.displays.some(d => d.output === out.modelData)
                icon: "brightness_6"; title: I18n.tr("Độ sáng")
                ValueSlider { from: 1; to: 100; suffix: "%"; value: Math.max(0, Brightness.get(out.modelData)); onMoved: v => Brightness.set(out.modelData, v, true) }
            }
        }
    }
    }
    RowLayout {
        Layout.fillWidth: true
        StyledText { Layout.fillWidth: true; wrapMode: Text.Wrap; text: I18n.tr("Lưu vào ~/.config/niri/sell-outputs.kdl — thêm include \"sell-outputs.kdl\" vào niri config để giữ sau khi khởi động lại"); size: "small"; color: Theme.colors.m3outline }
        Chip { text: I18n.tr("Áp dụng"); icon: "check"; selected: true; onClicked: page.apply() }
    }

    // 6.45: the brightness keys' step and the lowest level (lib/volprefs.js)
    SettingRow {
        icon: "brightness_low"; title: I18n.tr("Độ sáng thấp nhất"); description: I18n.tr("Phím, thanh trượt và hồ sơ không hạ màn hình dưới mức này")
        CfgSlider { from: 1; to: 50; suffix: "%"; key: "brightness.minPct"; def: 1 }
    }
    SettingRow {
        icon: "linear_scale"; title: I18n.tr("Bước độ sáng"); description: I18n.tr("Mỗi lần bấm phím độ sáng")
        CfgSlider { from: 1; to: 20; suffix: "%"; key: "brightness.stepPct"; def: 5 }
    }

    SectionTitle { text: "Hồ sơ màn hình" }
    SettingRow {
        icon: "dock"; title: I18n.tr("Tự áp hồ sơ khi cắm/rút màn")
        description: I18n.tr("Bộ màn đang cắm có hồ sơ đã lưu thì bật/tắt và xếp các màn đúng như lúc lưu (vd laptop cắm dock: tắt màn trong)")
        StyledSwitch { checked: DisplayProfiles.auto; onToggled: Config.set("display.autoProfiles", checked) }
    }
    SettingRow {
        icon: "save"; title: I18n.tr("Bộ màn đang cắm")
        description: DisplayProfiles.key + (DisplayProfiles.saved ? " — " + I18n.tr("đã có hồ sơ") : "")
        Chip { text: DisplayProfiles.saved ? I18n.tr("Lưu lại") : I18n.tr("Lưu bố cục hiện tại"); icon: "save"; selected: true; onClicked: DisplayProfiles.save() }
    }
    Repeater {
        model: Object.keys(DisplayProfiles.profiles)
        SettingRow {
            required property string modelData
            readonly property var p: DisplayProfiles.profiles[modelData] ?? ({})
            icon: modelData === DisplayProfiles.key ? "check_circle" : "desktop_windows"
            title: modelData
            description: Object.keys(p).map(k => k + ": " + (p[k].on ? (p[k].mode || "") + " ×" + (p[k].scale ?? 1) : I18n.tr("tắt"))).join(" · ")
            Chip { text: I18n.tr("Xoá"); icon: "delete"; onClicked: DisplayProfiles.forget(modelData) }
        }
    }

    // 6.52.2: auto-rotation (only with an accelerometer — iio-sensor-proxy)
    SettingRow {
        visible: AutoRotate.available
        icon: "screen_rotation"
        title: I18n.tr("Tự xoay màn hình")
        description: I18n.tr("Xoay màn tích hợp theo cảm biến gia tốc. Ô Khoá xoay trong bảng hệ thống giữ hướng hiện tại.")
        StyledSwitch { checked: !AutoRotate.locked; onToggled: AutoRotate.toggleLock() }
    }

    SectionTitle { text: "Ánh sáng đêm" }
    SettingRow {
        icon: "nightlight"; title: I18n.tr("Bật")
        StyledSwitch { checked: NightLight.enabled; onToggled: NightLight.toggle() }
    }
    SettingRow {
        icon: "schedule"; title: I18n.tr("Chế độ")
        Segmented { options: [{ value: "schedule", label: I18n.tr("Theo lịch") }, { value: "always", label: I18n.tr("Luôn bật") }]; value: NightLight.mode; onPicked: v => Config.set("nightLight.mode", v) }
    }
    SettingRow {
        icon: "thermostat"; title: I18n.tr("Nhiệt độ màu")
        ValueSlider { from: 2500; to: 6000; stepSize: 100; suffix: " K"; value: NightLight.temperature; onMoved: v => Config.set("nightLight.temperature", Math.round(v)) }
    }
    SettingRow {
        visible: NightLight.mode === "schedule"
        icon: "wb_twilight"; title: I18n.tr("Lịch"); description: I18n.tr("Giờ tối → giờ sáng (HH:MM)")
        TextBox { boxWidth: 90; text: Config.get("nightLight.sunset", "19:00"); onCommitted: t => { if (/^\d{1,2}:\d{2}$/.test(t)) Config.set("nightLight.sunset", t); } }
        StyledText { text: "→"; }
        TextBox { boxWidth: 90; text: Config.get("nightLight.sunrise", "06:30"); onCommitted: t => { if (/^\d{1,2}:\d{2}$/.test(t)) Config.set("nightLight.sunrise", t); } }
    }
}
