import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import Quickshell.Wayland._BackgroundEffect
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/settingsindex.js" as SI
import "../../lib/collapse.js" as Col
import "../../lib/settingsjump.js" as J
import "pages"

// Settings drawer (like the AI panel): slides out of the right screen edge, full height,
// with a navigation rail.
PanelWindow {
    id: win

    property int page: 0
    readonly property var pages: [
        { label: "Chung", icon: "settings_suggest", comp: generalC },
        { label: "Giao diện", icon: "palette", comp: appearanceC },
        { label: "Ứng dụng & con trỏ", icon: "format_paint", comp: lookC },
        { label: "Hình nền", icon: "wallpaper", comp: wallpaperC },
        { label: "Thanh trạng thái", icon: "toolbar", comp: barC },
        { label: "Dock & màn hình nền", icon: "dock_to_bottom", comp: dockC },
        { label: "Trình mở ứng dụng", icon: "search", comp: launcherC },
        { label: "Âm thanh", icon: "volume_up", comp: audioC },
        { label: "Mạng & Bluetooth", icon: "wifi", comp: networkC },
        { label: "Màn hình", icon: "monitor", comp: displayC },
        { label: "Bàn phím & chuột", icon: "keyboard", comp: inputC },
        { label: "Đèn RGB", icon: "lightbulb", comp: rgbC },
        { label: "Phím tắt", icon: "keyboard_command_key", comp: keysC },
        { label: "Cửa sổ", icon: "select_window", comp: windowsC },
        { label: "Thông báo & Nguồn", icon: "notifications", comp: notifC },
        { label: "Gaming", icon: "sports_esports", comp: gamingC },
        { label: "Ứng dụng mặc định", icon: "apps", comp: appsC },
        { label: "Ngày giờ & khởi động", icon: "event", comp: systemC },
        { label: "Đăng nhập", icon: "login", comp: loginC },
        { label: "Trợ lý AI", icon: "smart_toy", comp: aiC },
        { label: "Công cụ dòng lệnh", icon: "terminal", comp: cliC },
        { label: "Giới thiệu", icon: "info", comp: aboutC }
    ]

    // small headers in the navigation rail, before these pages (index → { id, label }); a click
    // folds the group (its pages hide, except the open one), remembered in settings.collapsedGroups
    readonly property var railGroups: {
        const g = {}, at = c => pages.findIndex(p => p.comp === c);
        g[at(appearanceC)] = { id: "personal", label: I18n.tr("Cá nhân hoá") };
        g[at(audioC)] = { id: "system", label: I18n.tr("Hệ thống") };
        g[at(aiC)] = { id: "advanced", label: I18n.tr("Nâng cao") };
        return g;
    }
    readonly property var railStarts: { const o = {}; for (const k in railGroups) o[k] = railGroups[k].id; return o; }
    readonly property var collapsedGroups: Config.get("settings.collapsedGroups", [])

    readonly property bool open: ShellState.settingsOpen
    readonly property string focusedOutput: Niri.focusedOutput ?? ""
    // The screen is chosen when the window opens and kept while it is visible: with
    // focus-follows-mouse, moving to another monitor must not drag an open panel along.
    property string pinnedOutput: ""
    onFocusedOutputChanged: if (!visible) pinnedOutput = focusedOutput
    onVisibleChanged: if (!visible) pinnedOutput = focusedOutput   // refresh on hide (a latch on show moved a shown surface: a binding loop)
    visible: open || card.shown
    screen: Quickshell.screens.find(s => s.name === (pinnedOutput || focusedOutput)) ?? Quickshell.screens[0]
    color: "transparent"
    WlrLayershell.namespace: "sell-settings"
    readonly property bool yielded: FilePicker.busy || LoginTheme.previewing   // a file dialog / the login preview on top
    WlrLayershell.layer: win.yielded ? WlrLayer.Bottom : Niri.fullscreen ? WlrLayer.Overlay : WlrLayer.Top  // below the bar (bar floats over drawers); under the windows while a file dialog or the login preview is open
    WlrLayershell.keyboardFocus: open && !win.yielded ? WlrKeyboardFocus.OnDemand : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    // Frosted drawer when the theme is translucent (niri blurs behind the panel).
    BackgroundEffect.blurRegion: card.shown && Theme.transparency.enabled ? cardBlur : null
    Region {
        id: cardBlur
        // the panel plus the bar strips merged into it, blurred as one surface
        Region { regions: [card.blurShape] }   // the panel as drawn (ears, square attached corners)
    }
    anchors { top: true; bottom: true; left: true; right: true }
    // Settings search
    readonly property var results: SI.search(search.text, x => I18n.tr(x))
    property string target: ""          // row title to scroll to after a jump
    property string targetFallback: ""  // its always-shown section heading, when the row may not be there (6.137)
    property string targetWithin: ""    // the group heading a twice-used title sits under
    function goTo(r: var): void {
        const i = pages.findIndex(p => p.label === r.page);
        if (i < 0) return;
        const j = SI.jumpTarget(r);
        target = j.target; targetFallback = j.fallback; targetWithin = j.within;
        revealTries = 0; revealRetry.stop(); pinHit = null;
        search.text = "";
        if (page === i) revealTarget(); else page = i;
    }
    // scroll the page to the first item whose title/text is the target, and flash it
    // (rows of embedded pages appear only after they read their file: try again for a moment)
    property int revealTries: 0
    function scrollToHit(hit: var): void {
        flick.contentY = J.scrollFor(hit.mapToItem(loader.item, 0, 0).y, flick.contentHeight, flick.height);
    }
    // 6.141: the hit stays in view while rows above it fill in (a Wi-Fi list growing after the jump),
    // until the user scrolls or the pin runs out (lib/settingsjump.js)
    property var pinHit: null
    property var pinState: null
    function pinTo(hit: var): void { pinHit = hit; pinState = J.pin(Date.now()); pinCheck.restart(); }
    function followPin(): void {
        if (!pinHit || !pinState) return;
        const user = flick.dragging || flick.flicking || vbar.pressed || wheel.last > pinState.at;
        const s = J.pinStep(pinState, Date.now(), user, flick.contentY, pinHit.mapToItem(loader.item, 0, 0).y, flick.contentHeight, flick.height);
        if (!s.keep) { pinHit = null; pinState = null; return; }
        if (s.y !== null) flick.contentY = s.y;
    }
    // (a row moving without the page height changing — a section folding above it — is caught by the tick)
    Timer { id: pinCheck; interval: 250; repeat: true; running: win.pinHit !== null; onTriggered: win.followPin() }
    Connections { target: flick; function onContentHeightChanged() { win.followPin(); } }
    Timer { id: revealRetry; interval: 150; onTriggered: win.revealTarget() }
    // the item titled `want` even when hidden (rows in a closed tab)
    function findAny(it: var, want: string, wantTr: string): var {
        for (const c of it?.children ?? []) {
            if (c.title === want || c.title === wantTr || ((c.text === want || c.text === wantTr) && c.font)) return c;
            const r = findAny(c, want, wantTr);
            if (r) return r;
        }
        return null;
    }
    // open every SettingTabs tab on the way from `item` up to the page; true when one changed
    function openTabOf(item: var): bool {
        let changed = false;
        for (let x = item; x && x !== loader.item; x = x.parent) {
            const p = x.parent, host = p?.parent;
            if (host?.isSettingTabs && p === host.stackItem) {
                const i = host.pageIndex(x);
                if (host.tabs[i]?.visible === false) return false;      // a hidden tab (e.g. Bộ gõ without fcitx5)
                if (i >= 0 && host.current !== i) { host.current = i; changed = true; }
            }
        }
        return changed;
    }
    // unfold the section heading (SectionTitle) that hides `item`; true when one changed
    function expandSectionOf(item: var): bool {
        for (let x = item; x && x !== loader.item; x = x.parent) {
            const kids = x.parent?.children ?? [];
            let title = null;
            for (let i = 0; i < kids.length && kids[i] !== x; i++) if (kids[i].isSectionTitle) title = kids[i];
            if (title?.collapsed) { title.expand(); return true; }
        }
        return false;
    }
    // tries before giving up on the target: shorter when there is a section heading to fall back on
    function revealMax(): int { return targetFallback ? 6 : 15; }
    // the target failed: try its section heading instead, else give up
    function revealFallback(): void {
        revealTries = 0;
        target = targetFallback; targetFallback = ""; targetWithin = "";
        if (target) revealRetry.restart();
    }
    function revealTarget(): void {
        const want = target, wantTr = I18n.tr(target);   // rows show the translated title
        if (!want) return;
        if (!loader.item) return;   // the page is still loading (the first open): onLoaded reveals it
        // a twice-used title: look only under its group's heading (the heading's parent)
        let root = loader.item;
        if (targetWithin) {
            const head = findAny(loader.item, targetWithin, I18n.tr(targetWithin));
            if (!head) { if (++revealTries < revealMax()) revealRetry.restart(); else revealFallback(); return; }
            root = head.parent;
        }
        const find = it => {
            for (const c of it.children ?? []) {
                if ((c.title === want || c.title === wantTr || ((c.text === want || c.text === wantTr) && c.font)) && c.visible) return c;
                const r = find(c);
                if (r) return r;
            }
            return null;
        };
        const hit = find(root);
        // not shown: maybe in a tab that isn't open (SettingTabs) — open it, then look again
        const hidden = hit ? null : findAny(root, want, wantTr);
        if (!hit && (openTabOf(hidden) || expandSectionOf(hidden))) { revealRetry.restart(); return; }
        if (!hit) {
            // a row that may not be there (shown on a condition): its section after a short wait,
            // else keep trying while embedded pages read their files
            if (++revealTries < revealMax()) revealRetry.restart(); else revealFallback();
            return;
        }
        target = ""; targetFallback = ""; targetWithin = ""; revealTries = 0;
        // a tab's own chip (a section shown as a tab): open that tab
        for (let x = hit; x && x !== loader.item; x = x.parent) {
            const host = x.parent?.parent;
            if (host?.isSettingTabs && x.parent !== host.stackItem && x.index !== undefined) { host.current = x.index; break; }
        }
        scrollToHit(hit);
        pinTo(hit);    // rows above may still be filling in: keep the row in view a moment
        flash.target = hit;
        flash.restart();
    }
    SequentialAnimation {
        id: flash
        property var target: null
        loops: 2
        NumberAnimation { target: flash.target; property: "opacity"; to: 0.35; duration: Math.round(160 * Theme.animScale) }
        NumberAnimation { target: flash.target; property: "opacity"; to: 1; duration: Math.round(220 * Theme.animScale) }
    }
    function jumpToRequested(): void {
        if (!ShellState.settingsPage) return;
        // "Page" or "Page › Row title" (IPC: shell settingsPage)
        const parts = ShellState.settingsPage.split(" › ");
        ShellState.settingsPage = "";
        goTo({ page: parts[0], title: parts[1] || parts[0] });
    }
    onOpenChanged: {
        if (open) {
            jumpToRequested(); Sounds.play("swoosh"); ShellState.close();
            if (ShellState.settingsQuery) { search.text = ShellState.settingsQuery; ShellState.settingsQuery = ""; }
        } else search.text = "";
    }
    Connections {
        target: ShellState
        function onSettingsPageChanged() { if (win.open) win.jumpToRequested(); }
        function onSettingsQueryChanged() { if (win.open && ShellState.settingsQuery) { search.text = ShellState.settingsQuery; ShellState.settingsQuery = ""; } }
        // Another drawer opening closes Settings (one drawer at a time).
        function onOpenPanelChanged() { if (ShellState.openPanel !== "") ShellState.settingsOpen = false; }
    }

    Shortcut { sequence: "Escape"; enabled: win.open; onActivated: ShellState.settingsOpen = false }
    MouseArea { anchors.fill: parent; enabled: win.open && !win.yielded; onClicked: ShellState.settingsOpen = false }   // (a file dialog open: never closes)

    EdgePanel {
        id: card
        edges: ["top", "right", "bottom"]
        from: "right"
        open: win.open
        padding: 0
        panelWidth: Math.min(width - 80, 1080)
        panelHeight: height

    RowLayout {
        anchors.fill: parent
        spacing: 0

        // Navigation rail: same surface as the drawer, separated by a hairline (no pasted-on block)
        Item {
            Layout.fillHeight: true
            Layout.preferredWidth: 250
            Rectangle {
                anchors.right: parent.right
                anchors.top: parent.top
                anchors.bottom: parent.bottom
                anchors.topMargin: Theme.padding.extraLarge
                anchors.bottomMargin: Theme.padding.extraLarge
                width: 1
                color: Theme.colors.m3outlineVariant
                opacity: 0.6
            }

            // Scrolls when the pages don't fit (short screens).
            Flickable {
                id: railFlick
                SmoothWheel { view: railFlick }
                anchors.fill: parent
                anchors.margins: Theme.padding.large
                contentHeight: railCol.implicitHeight
                interactive: contentHeight > height
                boundsBehavior: Flickable.StopAtBounds
                clip: true
            ColumnLayout {
                id: railCol
                width: railFlick.width
                spacing: 2
                StyledText { text: I18n.tr("Cài đặt"); size: "large"; font.weight: Font.Bold; Layout.bottomMargin: Theme.spacing.small; Layout.leftMargin: Theme.padding.normal }
                // Search every setting (all pages); results replace the page until cleared
                SearchField {
                    id: search
                    Layout.fillWidth: true
                    Layout.bottomMargin: Theme.spacing.normal
                    implicitHeight: 40
                    placeholder: I18n.tr("Tìm cài đặt…")
                    field.Keys.onPressed: e => {
                        if (e.key === Qt.Key_Escape && search.text !== "") { search.text = ""; e.accepted = true; }
                        else if ((e.key === Qt.Key_Return || e.key === Qt.Key_Enter) && win.results.length) { win.goTo(win.results[0]); e.accepted = true; }
                    }
                }
                Repeater {
                    model: win.pages
                    ColumnLayout {
                        id: railItem
                        required property var modelData
                        required property int index
                        readonly property var group: win.railGroups[index] ?? null
                        readonly property bool shown: Col.pageShown(win.railStarts, win.collapsedGroups, index, win.page)
                        Layout.fillWidth: true
                        spacing: 0
                        visible: !!group || shown
                        // group header: click to fold / unfold
                        StyledRect {
                            visible: !!railItem.group
                            Layout.fillWidth: true
                            Layout.topMargin: Theme.spacing.normal
                            implicitHeight: 26
                            radius: Theme.rounding.full
                            color: "transparent"
                            readonly property bool folded: !!railItem.group && Col.has(win.collapsedGroups, railItem.group.id)
                            RowLayout {
                                anchors.fill: parent
                                anchors.leftMargin: Theme.padding.large
                                anchors.rightMargin: Theme.padding.normal
                                StyledText { Layout.fillWidth: true; text: railItem.group?.label ?? ""; size: "small"; font.weight: Font.DemiBold; color: Theme.colors.m3primary }
                                MaterialIcon { icon: parent.parent.folded ? "chevron_right" : "expand_more"; font.pixelSize: Theme.fontSize.large; color: Theme.colors.m3primary }
                            }
                            StateLayer { radius: parent.radius; onActivated: Config.set("settings.collapsedGroups", Col.toggle(win.collapsedGroups, railItem.group.id)) }
                        }
                    StyledRect {
                        readonly property var modelData: railItem.modelData
                        readonly property int index: railItem.index
                        readonly property bool sel: win.page === index
                        visible: railItem.shown
                        Layout.fillWidth: true
                        implicitHeight: 42
                        radius: Theme.rounding.full
                        color: sel ? Theme.tint(Theme.colors.m3secondaryContainer) : "transparent"
                        RowLayout {
                            anchors.fill: parent
                            anchors.leftMargin: Theme.padding.large
                            spacing: Theme.spacing.normal
                            MaterialIcon { icon: parent.parent.modelData.icon; fill: parent.parent.sel ? 1 : 0; font.pixelSize: Theme.fontSize.large; color: parent.parent.sel ? Theme.colors.m3onSecondaryContainer : Theme.colors.m3onSurfaceVariant }
                            StyledText { Layout.fillWidth: true; text: I18n.tr(parent.parent.modelData.label); font.weight: parent.parent.sel ? Font.DemiBold : Font.Normal; color: parent.parent.sel ? Theme.colors.m3onSecondaryContainer : Theme.colors.m3onSurface }
                        }
                        StateLayer { radius: parent.radius; onActivated: { Sounds.play("tick"); win.page = parent.index; } }
                    }
                    }
                }
            }
            }
        }

        // Right side: the config error strip above the page (a column: in the row it sat beside the
        // page and its unwrapped text took the width)
        ColumnLayout {
            Layout.fillWidth: true
            Layout.fillHeight: true
            spacing: 0

            // config.json can't be read: nothing changed here is saved until it is fixed
            StyledRect {
                visible: Config.parseError
                Layout.fillWidth: true
                Layout.leftMargin: Theme.padding.extraLarge
                Layout.rightMargin: Theme.padding.extraLarge
                Layout.topMargin: Theme.padding.large
                implicitHeight: errRow.implicitHeight + Theme.padding.normal * 2
                radius: Theme.rounding.normal
                color: Theme.colors.m3errorContainer
                RowLayout {
                    id: errRow
                    anchors.fill: parent
                    anchors.margins: Theme.padding.normal
                    spacing: Theme.spacing.normal
                    MaterialIcon { icon: "error"; fill: 1; color: Theme.colors.m3onErrorContainer }
                    StyledText {
                        Layout.fillWidth: true
                        Layout.preferredWidth: 1      // wraps to the space left, never widens the strip
                        wrapMode: Text.Wrap
                        color: Theme.colors.m3onErrorContainer
                        text: I18n.tr("config.json bị lỗi cú pháp — thay đổi ở đây chưa được lưu. Sửa file, hoặc đặt lại mặc định (bản lỗi được giữ lại bên cạnh).") + (Config.errorText ? "\n" + Config.errorText : "")
                    }
                    Chip { text: I18n.tr("Mở file"); icon: "edit_document"; onClicked: { ShellState.settingsOpen = false; Quickshell.execDetached(["xdg-open", Paths.configFile]); } }
                    Chip { text: I18n.tr("Đặt lại mặc định"); icon: "restart_alt"; onClicked: Config.resetBroken() }
                }
            }

            // Search results (while typing)
            Flickable {
                id: resFlick
                SmoothWheel { view: resFlick }
                visible: search.text.trim() !== ""
                Layout.fillWidth: true
                Layout.fillHeight: true
                contentHeight: resCol.implicitHeight + Theme.padding.extraLarge * 2
                clip: true
                boundsBehavior: Flickable.StopAtBounds
                ColumnLayout {
                    id: resCol
                    x: Theme.padding.extraLarge; y: Theme.padding.extraLarge
                    width: resFlick.width - Theme.padding.extraLarge * 2
                    spacing: 4
                    StyledText { text: win.results.length ? win.results.length + I18n.tr(" kết quả cho “") + search.text.trim() + "”" : I18n.tr("Không thấy cài đặt nào khớp"); color: Theme.colors.m3onSurfaceVariant; Layout.bottomMargin: 6 }
                    Repeater {
                        model: win.results
                        StyledRect {
                            id: res
                            required property var modelData
                            Layout.fillWidth: true
                            implicitHeight: rl.implicitHeight + 16
                            radius: Theme.rounding.normal
                            color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
                            RowLayout {
                                id: rl
                                anchors.left: parent.left; anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter
                                anchors.leftMargin: 14; anchors.rightMargin: 14
                                spacing: 12
                                MaterialIcon { icon: res.modelData.icon; color: Theme.colors.m3primary; font.pixelSize: Theme.fontSize.large }
                                ColumnLayout {
                                    Layout.fillWidth: true; Layout.preferredWidth: 1; spacing: 0
                                    StyledText { Layout.fillWidth: true; text: I18n.tr(res.modelData.title); font.weight: Font.DemiBold; wrapMode: Text.Wrap }
                                    StyledText { Layout.fillWidth: true; text: I18n.tr(res.modelData.page) + (res.modelData.section ? " › " + I18n.tr(res.modelData.section) : "") + (res.modelData.group ? " › " + I18n.tr(res.modelData.group) : "") + (res.modelData.desc ? " · " + J.searchDesc(I18n.tr(res.modelData.desc)) : ""); size: "small"; color: Theme.colors.m3onSurfaceVariant; wrapMode: Text.Wrap }
                                }
                                MaterialIcon { icon: "arrow_forward"; color: Theme.colors.m3onSurfaceVariant }
                            }
                            StateLayer { radius: res.radius; onActivated: win.goTo(res.modelData) }
                        }
                    }
                }
            }

            // Page
            Flickable {
                id: flick
                SmoothWheel { id: wheel; view: flick }
                visible: !resFlick.visible
                Layout.fillWidth: true
                Layout.fillHeight: true
                contentHeight: loader.height + Theme.padding.extraLarge * 2
                clip: true
                boundsBehavior: Flickable.StopAtBounds
                ScrollBar.vertical: ScrollBar { id: vbar; contentItem: Rectangle { implicitWidth: 4; radius: 2; color: Qt.alpha(Theme.colors.m3onSurface, 0.35) } background: null }

                Loader {
                    id: loader
                    x: Theme.padding.extraLarge
                    y: Theme.padding.extraLarge
                    width: flick.width - Theme.padding.extraLarge * 2
                    sourceComponent: win.pages[win.page].comp
                    active: win.visible            // a closed Settings keeps no page (and its processes) alive
                    // the page is exactly as wide as the view (wide children wrap/shrink, never overflow)
                    onLoaded: { win.pinHit = null; flick.contentY = 0; item.width = Qt.binding(() => loader.width); if (win.target) Qt.callLater(win.revealTarget); }
                }
            }
        }
    }

    }

    Component { id: appearanceC; AppearancePage {} }
    Component { id: wallpaperC; WallpaperPage {} }
    Component { id: lookC; LookPage {} }
    Component { id: barC; BarPage {} }
    Component { id: dockC; DockDesktopPage {} }
    Component { id: audioC; AudioPage {} }
    Component { id: networkC; NetworkPage {} }
    Component { id: displayC; DisplayPage {} }
    Component { id: inputC; InputPage {} }
    Component { id: windowsC; WindowsPage {} }
    Component { id: notifC; NotifPowerPage {} }
    Component { id: gamingC; GamingPage {} }
    Component { id: rgbC; RgbPage {} }
    Component { id: appsC; AppsPage {} }
    Component { id: launcherC; LauncherPage {} }
    Component { id: generalC; GeneralPage {} }
    Component { id: cliC; CliPage {} }
    Component { id: systemC; SystemPage {} }
    Component { id: loginC; LoginPage {} }
    Component { id: aiC; AiPage {} }
    Component { id: keysC; ShortcutsPage {} }
    Component { id: aboutC; AboutPage {} }
}
