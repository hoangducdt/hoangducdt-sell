import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components
import "../../lib/wallpaper.js" as W
import "../../lib/outputs.js" as Out

// Carousel wallpaper picker.
// Keys: ←/→ choose · Enter apply · Ctrl+F favourite · Tab filter · Esc close · typing searches.
DrawerWindow {
    id: win

    open: ShellState.openPanel === "wallpaper"
    readonly property var filters: [
        { id: "all", label: I18n.tr("Tất cả"), icon: "apps" },
        { id: "images", label: I18n.tr("Ảnh"), icon: "image" },
        { id: "videos", label: "Video", icon: "movie" },
        { id: "favorites", label: I18n.tr("Yêu thích"), icon: "favorite" },
        { id: "recent", label: I18n.tr("Gần đây"), icon: "history" },
        // 6.71.1: wallpapers from the web (OnlineStrip) — not in Tab's cycle: the network only when picked
        { id: "online", label: I18n.tr("Trực tuyến"), icon: "cloud" }
    ]
    property string filter: "all"
    // Target screens: [] = all screens.
    property var targets: []
    property bool monitorsOpen: false
    // the screen whose widgets "Chỉnh widget" edits: the one picked target, else the picker's screen
    readonly property string editScreen: targets.length === 1 ? targets[0] : (pinnedOutput || focusedOutput)
    property bool resOpen: false
    // playback resolution of video wallpapers for the target screens ([] = all)
    readonly property var resScreens: targets.length ? Quickshell.screens.filter(sc => targets.indexOf(sc.name) >= 0) : Quickshell.screens
    readonly property var resCurrent: {
        const cs = resScreens.map(sc => ScaledVideos.choiceFor(sc.name));
        return cs.every(c => c === cs[0]) ? cs[0] : null;     // mixed → nothing highlighted
    }
    // the highlighted wallpaper's video size: higher options are locked
    readonly property int resMaxH: {
        const p = items[view.currentIndex] ?? "";
        const v = W.kind(p) === "video" ? ScaledVideos.probe(p) : null;
        if (!v) return 0;
        let m = 0;
        for (const sc of resScreens) m = Math.max(m, W.coverHeight(v.w, v.h, sc.width * (sc.devicePixelRatio || 1), sc.height * (sc.devicePixelRatio || 1)));
        return m;
    }
    function toggleTarget(name: string): void {
        const t = targets.indexOf(name) >= 0 ? targets.filter(n => n !== name) : targets.concat([name]);
        targets = t.length === Quickshell.screens.length ? [] : t;
    }
    property string hue: ""            // colour bucket filter ("" = any)
    readonly property var hueSwatches: [
        { id: "red", hex: "#e53935", label: I18n.tr("Đỏ") }, { id: "orange", hex: "#fb8c00", label: I18n.tr("Cam") },
        { id: "yellow", hex: "#fdd835", label: I18n.tr("Vàng") }, { id: "green", hex: "#43a047", label: I18n.tr("Lục") },
        { id: "blue", hex: "#1e88e5", label: I18n.tr("Lam") }, { id: "purple", hex: "#8e24aa", label: I18n.tr("Tím") },
        { id: "pink", hex: "#ec407a", label: I18n.tr("Hồng") }, { id: "gray", hex: "#9e9e9e", label: I18n.tr("Xám") }
    ]
    // 6.72.1: the resolution filter — "screen": at least the (chosen / focused) screen's pixels
    property string resId: ""
    readonly property var resChoices: [
        { id: "screen", label: I18n.tr("≥ màn hình") }, { id: "fhd", label: "FHD" }, { id: "qhd", label: "QHD" }, { id: "uhd", label: "4K" }
    ]
    readonly property var resMin: {
        if (resId === "screen") {
            const sc = Quickshell.screens.find(x => x.name === editScreen) ?? Quickshell.screens[0];
            const d = sc?.devicePixelRatio ?? 1;
            return sc ? [Math.round(sc.width * d), Math.round(sc.height * d)] : null;
        }
        return ({ fhd: [1920, 1080], qhd: [2560, 1440], uhd: [3840, 2160] })[resId] ?? null;
    }
    function hueLabel(id: string): string { return hueSwatches.find(c => c.id === id)?.label ?? id; }
    readonly property var items: W.filterItems(Wallpaper.files, {
        filter: filter, query: search.text, favorites: Wallpaper.favorites, history: Wallpaper.history, folded: Wallpaper.folded,
        color: hue, colors: WallColors.colors, res: resMin, sizes: WallColors.sizes
    })

    function close(): void {
        ShellState.close();
    }
    function apply(i: int): void {
        if (i < 0 || i >= items.length) return;
        if (view.currentIndex !== i) {
            view.currentIndex = i;
            return;
        }
        Wallpaper.set(items[i], win.targets);
    }
    function cycleFilter(d: int): void {
        const fs = filters.filter(f => f.id !== "online");
        const i = fs.findIndex(f => f.id === filter);
        filter = fs[(i + d + fs.length) % fs.length].id;
    }
    readonly property bool online: filter === "online"
    onOnlineChanged: if (online) onlineStrip.start()

    onOpenChanged: {
        if (!open) return;
        Sounds.play("swoosh");
        search.text = "";
        filter = "all";
        hue = "";
        resId = "";
        view.pinnedPreview = "";
        Wallpaper.refresh();
        Qt.callLater(() => {
            const i = items.indexOf(Wallpaper.current);
            view.positionViewAtIndex(Math.max(0, i), ListView.Center);
            view.currentIndex = Math.max(0, i);
            search.field.forceActiveFocus();
        });
    }
    onItemsChanged: if (view.currentIndex >= items.length) view.currentIndex = Math.max(0, items.length - 1)

    layerNamespace: "sell-wallpaper-picker"
    panelCard: card

    // Scrim — click to close
    Rectangle {
        anchors.fill: parent
        color: Theme.colors.m3scrim
        opacity: win.open ? 0.45 : 0

        Behavior on opacity {
            Anim { kind: "effects" }
        }
        MouseArea {
            anchors.fill: parent
            onClicked: win.close()
        }
    }

    EdgePanel {
        id: card
        edges: ["bottom"]
        open: win.open
        padding: 0
        panelWidth: Math.min(width - 80, 1500)
        panelHeight: column.implicitHeight + Theme.padding.extraLarge * 2


        ColumnLayout {
            id: column

            // Narrow screens: icon-only filter chips, no item count.
            readonly property bool narrow: card.panelWidth < 1150

            anchors.fill: parent
            anchors.margins: Theme.padding.extraLarge
            spacing: Theme.spacing.large

            // Toolbar: filter label · kind/favourite/recent icons · colour dots · search
            StyledRect {
                id: toolbar
                Layout.alignment: Qt.AlignHCenter
                Layout.maximumWidth: column.width
                implicitWidth: tools.implicitWidth + Theme.padding.normal * 2
                implicitHeight: 44
                radius: Theme.rounding.full
                color: Theme.tint(Theme.colors.m3surfaceContainerHighest)

                RowLayout {
                    id: tools
                    anchors.centerIn: parent
                    spacing: Theme.spacing.small

                    StyledText {
                        Layout.leftMargin: Theme.padding.normal
                        Layout.rightMargin: Theme.padding.small
                        text: (win.filters.find(f => f.id === win.filter)?.label ?? "") + (win.hue ? " · " + win.hueLabel(win.hue) : "")
                            + (win.resId && !win.online ? " · " + (win.resChoices.find(c => c.id === win.resId)?.label ?? "") : "")
                            + "  " + (win.online ? OnlineWalls.items.length : win.items.length)
                        font.weight: Font.DemiBold
                    }
                    Repeater {
                        model: win.filters
                        IconButton {
                            required property var modelData
                            icon: modelData.icon
                            tooltip: modelData.label ?? ""
                            toggled: win.filter === modelData.id
                            padding: 6
                            onClicked: win.filter = modelData.id
                        }
                    }
                    Rectangle { implicitWidth: 1; implicitHeight: 22; color: Theme.colors.m3outlineVariant }
                    Repeater {
                        model: win.online ? [] : win.hueSwatches
                        Rectangle {
                            required property var modelData
                            readonly property bool sel: win.hue === modelData.id
                            implicitWidth: 24
                            implicitHeight: 24
                            radius: 7
                            color: modelData.hex
                            border.width: sel ? 2 : 0
                            border.color: Theme.colors.m3onSurface
                            scale: sel ? 1.12 : (swatchMouse.containsMouse ? 1.06 : 1)
                            Behavior on scale { Anim { kind: "fastSpatial" } }
                            MouseArea {
                                id: swatchMouse
                                anchors.fill: parent
                                hoverEnabled: true
                                cursorShape: Qt.PointingHandCursor
                                onClicked: { Sounds.play("tick"); win.hue = parent.sel ? "" : parent.modelData.id; WallColors.ensure(); }
                            }
                        }
                    }
                    // 6.72.1: at least this resolution (sizes: WallColors.sizes) — one small toggle like the dots:
                    // a click steps through the choices, a right click clears it
                    StyledRect {
                        id: resChip
                        visible: !win.online
                        readonly property bool sel: win.resId !== ""
                        implicitWidth: resLabel.implicitWidth + 14
                        implicitHeight: 24
                        radius: 7
                        color: sel ? Theme.colors.m3primary : Theme.colors.m3surfaceContainerHighest
                        scale: resMouse.containsMouse ? 1.06 : 1
                        Behavior on scale { Anim { kind: "fastSpatial" } }
                        StyledText {
                            id: resLabel
                            anchors.centerIn: parent
                            text: win.resChoices.find(c => c.id === win.resId)?.label ?? I18n.tr("Mọi cỡ")
                            size: "small"; font.weight: Font.DemiBold
                            color: resChip.sel ? Theme.colors.m3onPrimary : Theme.colors.m3onSurfaceVariant
                        }
                        MouseArea {
                            id: resMouse
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            acceptedButtons: Qt.LeftButton | Qt.RightButton
                            onClicked: e => {
                                Sounds.play("tick");
                                const ids = [""].concat(win.resChoices.map(c => c.id));
                                win.resId = e.button === Qt.RightButton ? "" : ids[(ids.indexOf(win.resId) + 1) % ids.length];
                                WallColors.ensure();
                            }
                        }
                        Tooltip { target: resChip; text: I18n.tr("Độ phân giải tối thiểu — bấm để đổi, chuột phải để bỏ"); hovered: resMouse.containsMouse }
                    }
                    Rectangle { implicitWidth: 1; implicitHeight: 22; color: Theme.colors.m3outlineVariant }
                    // Monitor selector: collapsed to one button, expands into a chip per screen
                    IconButton {
                        visible: Quickshell.screens.length > 1
                        icon: "monitor"
                        tooltip: I18n.tr("Chọn màn hình")
                        toggled: win.monitorsOpen || win.targets.length > 0
                        padding: 6
                        onClicked: win.monitorsOpen = !win.monitorsOpen
                    }
                    Chip {
                        visible: win.monitorsOpen
                        text: I18n.tr("Tất cả")
                        selected: win.targets.length === 0
                        onClicked: win.targets = []
                    }
                    Repeater {
                        model: win.monitorsOpen ? Quickshell.screens : []
                        Chip {
                            required property var modelData
                            text: modelData.name + " · " + Out.shortModel(modelData.model, modelData.manufacturer)
                            icon: "desktop_windows"
                            selected: win.targets.indexOf(modelData.name) >= 0
                            onClicked: win.toggleTarget(modelData.name)
                        }
                    }
                    Rectangle { visible: Quickshell.screens.length > 1; implicitWidth: 1; implicitHeight: 22; color: Theme.colors.m3outlineVariant }
                    // Video playback resolution for the chosen screens (all, or the ones picked above)
                    IconButton {
                        icon: "aspect_ratio"
                        tooltip: I18n.tr("Độ phân giải video")
                        toggled: win.resOpen
                        padding: 6
                        onClicked: win.resOpen = !win.resOpen
                    }
                    Repeater {
                        model: win.resOpen ? W.RESOLUTIONS : []
                        Chip {
                            required property var modelData
                            readonly property bool locked: typeof modelData === "number" && win.resMaxH > 0 && modelData > win.resMaxH * 1.1
                            text: modelData === "auto" ? I18n.tr("Tự động") : modelData === "source" ? I18n.tr("Gốc") : modelData === 2160 ? "4K" : modelData + "p"
                            selected: win.resCurrent === modelData
                            opacity: locked ? 0.38 : 1
                            enabled: !locked
                            onClicked: ScaledVideos.setChoice(win.targets, modelData)
                        }
                    }
                    Rectangle { implicitWidth: 1; implicitHeight: 22; color: Theme.colors.m3outlineVariant }
                    // the desktop widgets drawn over this wallpaper: straight into their editor
                    Chip {
                        text: I18n.tr("Chỉnh widget"); icon: "widgets"
                        onClicked: { const out = win.editScreen; win.close(); Widgets.startEdit(out); }   // taken before close moves the pin
                    }
                    IconButton {
                        icon: "settings"
                        padding: 6
                        onClicked: { win.close(); ShellState.settingsPage = "Hình nền › Độ phân giải khi phát video"; ShellState.settingsOpen = true; }
                    }
                    Rectangle { implicitWidth: 1; implicitHeight: 22; color: Theme.colors.m3outlineVariant }
                    SearchField {
                        id: search

                        Layout.preferredWidth: column.narrow ? 160 : 220
                        placeholder: I18n.tr("Tìm…")

                    field.Keys.onPressed: e => {
                        if (e.key === Qt.Key_Escape) { win.close(); e.accepted = true; }
                        else if (win.online && (e.key === Qt.Key_Left || e.key === Qt.Key_Right)) { onlineStrip.step(e.key === Qt.Key_Right ? 1 : -1); e.accepted = true; }
                        else if (win.online && (e.key === Qt.Key_Return || e.key === Qt.Key_Enter)) { onlineStrip.apply(); e.accepted = true; }
                        else if (e.key === Qt.Key_Left) { view.decrementCurrentIndex(); e.accepted = true; }
                        else if (e.key === Qt.Key_Right) { view.incrementCurrentIndex(); e.accepted = true; }
                        else if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter) { Wallpaper.set(win.items[view.currentIndex] ?? "", win.targets); e.accepted = true; }
                        else if (e.key === Qt.Key_Tab) { win.cycleFilter(1); e.accepted = true; }
                        else if (e.key === Qt.Key_Backtab) { win.cycleFilter(-1); e.accepted = true; }
                        else if (e.key === Qt.Key_F && (e.modifiers & Qt.ControlModifier)) {
                            const p = win.items[view.currentIndex];
                            if (p) Wallpaper.toggleFavorite(p);
                            e.accepted = true;
                        }
                    }
                    }
                }
            }
            StyledText {
                visible: win.resId !== "" && WallColors.sizesMissing > 0
                Layout.alignment: Qt.AlignHCenter
                text: I18n.tr("Đang đọc kích thước… còn %1 hình").arg(WallColors.sizesMissing)
                size: "small"
                color: Theme.colors.m3outline
            }
            StyledText {
                visible: win.hue !== "" && WallColors.missing > 0
                Layout.alignment: Qt.AlignHCenter
                text: I18n.tr("Đang phân tích màu… còn ") + WallColors.missing + I18n.tr(" hình")
                size: "small"
                color: Theme.colors.m3outline
            }

            OnlineStrip {
                id: onlineStrip
                visible: win.online
                Layout.fillWidth: true
                query: win.online ? search.text : ""
                targets: win.targets
            }

            ListView {
                id: view

                readonly property real cardW: 220
                property string pinnedPreview: ""

                visible: !win.online
                Layout.fillWidth: true
                Layout.preferredHeight: 140 * 1.6 + Theme.spacing.large + 28
                orientation: ListView.Horizontal
                clip: true
                reuseItems: true
                cacheBuffer: 1200
                highlightRangeMode: ListView.StrictlyEnforceRange
                preferredHighlightBegin: width / 2 - cardW * 0.8
                preferredHighlightEnd: width / 2 + cardW * 0.8
                highlightMoveDuration: Theme.duration("normal")
                boundsBehavior: Flickable.StopAtBounds
                model: ScriptModel {
                    values: win.items
                }

                delegate: WallpaperCard {
                    baseWidth: view.cardW
                    onPicked: i => win.apply(i)
                }

                WheelStepper {
                    onStep: d => d > 0 ? view.decrementCurrentIndex() : view.incrementCurrentIndex()
                }

                StyledText {
                    anchors.centerIn: parent
                    visible: win.items.length === 0
                    text: Wallpaper.files.length === 0 ? I18n.tr("Không tìm thấy hình nền trong ") + Wallpaper.dirs.join(", ") : I18n.tr("Không có kết quả")
                    color: Theme.colors.m3onSurfaceVariant
                }
            }

            StyledText {
                Layout.alignment: Qt.AlignHCenter
                Layout.fillWidth: true
                horizontalAlignment: Text.AlignHCenter
                text: I18n.tr("←/→ chọn · Enter đặt · Ctrl+F yêu thích · Tab đổi bộ lọc · Esc đóng")
                size: "small"
                color: Theme.colors.m3outline
            }
        }
    }
}
