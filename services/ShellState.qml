pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/features.js" as Features
import "../lib/lock.js" as LK

// Which panel is open (one at a time) and on which screen.
Singleton {
    id: root

    property string openPanel: ""
    property double wokeAt: 0          // last resume from suspend (clocks / calendars catch up)
    onOpenPanelChanged: {
        if (openPanel === "") openedByHover = false;
        if (openPanel !== "desktopmenu") dockHold = "";
    }

    // Hover-to-open (bar.hoverOpen): resting on a bar module opens its panel; it closes again
    // once the pointer has left both the module and the panel. A click on the module keeps it.
    property bool openedByHover: false
    property int barHovers: 0          // bar modules under the pointer
    property int panelHovers: 0        // open panels under the pointer
    function barHover(on: bool): void { barHovers = Math.max(0, barHovers + (on ? 1 : -1)); }
    function panelHover(on: bool): void { panelHovers = Math.max(0, panelHovers + (on ? 1 : -1)); }
    readonly property bool hoverAway: openedByHover && barHovers === 0 && panelHovers === 0
    onHoverAwayChanged: if (hoverAway) hoverClose.restart(); else hoverClose.stop()
    Timer { id: hoverClose; interval: 450; onTriggered: if (root.hoverAway) root.close() }
    // open (never toggle closed) on hover; `isOpen` says whether that panel/page is already up
    function hoverOpen(isOpen: bool, open: var): void {
        if (isOpen || locked || settingsOpen) return;
        const was = openPanel;
        open();
        // a panel already up keeps its kind (one pinned by a click stays pinned)
        if (was === "") openedByHover = openPanel !== "";
    }
    // a click on a panel opened by hover keeps it open instead of closing it
    function pinHovered(name: string): bool {
        if (openPanel === name && openedByHover) { openedByHover = false; return true; }
        return false;
    }
    property string panelScreen: ""
    property string launcherPrefix: ""
    property bool settingsOpen: false
    property bool locked: false        // the lock screen (modules/lock) is up
    property real lockedAt: 0          // 6.107: when it came up (the lock's notifications widget shows what came after)
    // 6.89 (lockScreen.screenshot): every screen is shot first (lib/lock.js shotArgv), then it locks —
    // at the latest after 1.5 s (a grim that hangs never keeps the screen unlocked); the lock screen
    // shows the shot of its screen blurred (modules/lock/LockSurface.qml). Removed after unlocking.
    // 6.128: why the screen locked — "idle" (by itself: may have a grace, lib/lock.js graceUntil) or ""
    property string lockReason: ""
    function lock(): void { if (!locked) lockReason = ""; _lock(); }
    function lockIdle(): void { if (!locked) lockReason = "idle"; _lock(); }
    function _lock(): void {
        close();
        if (locked) return;
        if (Config.get("lockScreen.screenshot", false) !== true) { locked = true; return; }
        if (lockShooter.running) return;
        lockShooter.stamp = Date.now();
        lockShooter.command = LK.shotArgv(lockShotBase, lockShooter.stamp, Quickshell.screens.map(s => s.name));
        lockShooter.running = true;
        lockShotLate.restart();
    }
    readonly property string lockShotBase: Paths.runtimeDir + "/" + Paths.appName + "-lockshot"
    property real lockShotStamp: 0     // the shots the lock screen shows (0: none)
    Process {
        id: lockShooter
        property real stamp: 0
        onExited: { root.lockShotStamp = stamp; lockShotLate.stop(); root.locked = true; }
    }
    Timer { id: lockShotLate; interval: 1500; onTriggered: root.locked = true }
    onLockedChanged: {
        if (locked) lockedAt = Date.now();
        else if (lockShotStamp > 0) {
            lockShotStamp = 0;
            Quickshell.execDetached(LK.shotCleanArgv(lockShotBase));
        }
    }
    property string settingsQuery: ""   // pre-fills the Settings search (IPC shell settingsSearch)
    property string settingsPage: ""   // label of the page to open (e.g. "Trợ lý AI")
    property string syspanelPage: ""   // page to open the system panel on

    property string networkMode: "wifi"  // wifi | bluetooth | audio (network popup tab)

    function openNetwork(mode: string): void {
        if (networkMode === mode && pinHovered("network")) return;
        if (openPanel === "network" && networkMode === mode) { openPanel = ""; return; }
        networkMode = mode ?? "wifi";
        openPanel = "network";
    }

    function openSyspanel(page: string): void {
        if (syspanelPage === page && pinHovered("syspanel")) return;
        if (openPanel === "syspanel" && syspanelPage === page) { openPanel = ""; return; }
        syspanelPage = page ?? "";
        openPanel = "";
        openPanel = "syspanel";
    } // text the launcher opens with (e.g. ";" for clipboard)

    function openLauncher(prefix: string): void {
        launcherPrefix = prefix ?? "";
        openPanel = "launcher";
    }

    // Dashboard tabs: 0 overview, 1 media (player, lyrics, equaliser), 2 performance, 3 weather.
    // Each part of the bar's centre opens the tab that holds it.
    property int dashboardTab: 0
    function openDashboard(tab: int): void {
        if (!Features.panelOn(Config.get("features", {}), "dashboard")) return;   // turned off (lib/features.js)
        if (dashboardTab === tab && pinHovered("dashboard")) return;
        if (openPanel === "dashboard" && dashboardTab === tab) { openPanel = ""; return; }
        dashboardTab = tab;
        openPanel = "dashboard";
    }

    // Quick tools: the tab to show next (IPC powertimer show); the panel resets it to -1
    property int quickTab: -1
    property string quickCode: ""     // Quick tools: open the QR tab with this text (Wi-Fi sharing, 6.9)
    property bool quickPower: false   // Quick tools: open on Timer → power timer
    function toggle(name: string, screenName: string): void {
        if (!Features.panelOn(Config.get("features", {}), name)) return;   // turned off (lib/features.js)
        if (name === "media") { openDashboard(1); return; }   // the media drawer lives in the dashboard
        if (name === "docker") { openDashboard(6); return; }  // 6.153: the dashboard's Docker tab
        if (pinHovered(name)) return;
        if (openPanel === name) {
            openPanel = "";
        } else {
            openPanel = name;
            panelScreen = screenName ?? "";
        }
    }
    // Tray menu drawer: the hovered/clicked tray item, its x on screen and the screen.
    property var trayItem: null
    property real trayX: 0
    property string trayScreen: ""
    property bool trayIconHovered: false
    property real trayOpenedAt: 0
    function showTray(item: var, x: real, screenName: string): void {
        if (openPanel !== "tray" || trayItem !== item) trayOpenedAt = Date.now();
        trayItem = item;
        trayX = x;
        trayScreen = screenName;
        if (openPanel !== "tray") openPanel = "tray";
    }
    signal trayMenuRequested(int index)
    // 6.155.2: a bar chip's hover info as a drawer out of the bar (components/BarInfo.qml →
    // modules/bar/BarInfoDrawer.qml), like the tray's: the BarInfo pointed at, its x on screen, the screen
    property var barInfo: null
    property real barInfoX: 0
    property string barInfoScreen: ""
    property bool barInfoHovered: false
    function showBarInfo(src: var, x: real, screenName: string): void {
        barInfoX = x;
        barInfoScreen = screenName;
        barInfo = src;
    }
    function hideBarInfo(src: var): void { if (barInfo === src) { barInfo = null; barInfoHovered = false; } }
    // 6.87.1: refresh custom bar modules — by id, "all", or signal number (IPC custom; lib/custommods.js matches)
    signal customRefresh(string id, int sig)
    // Settings → Đăng nhập: open the lock preview with its full-screen widget editor
    signal editLockLayout()
    // a slider dragged in a panel (brightness, mic, an app's volume): the OSD shows its level
    signal osdLevel(string icon, string image, string label, real value)
    property real desktopX: 0
    // Dock context menu
    property var dockItem: null
    // 6.86.5: an app dragged out of a folder popup over the dock: { screen, slot } (the gap it would land in) or null
    property var dockOutSlot: null
    property real dockX: 0
    function showDockMenu(item: var, x: real, screenName: string): void {
        dockItem = item;
        dockX = x;
        panelScreen = screenName;
        openPanel = "dockmenu";
    }
    // Each screen's dock as drawn: reach = from the screen edge to its outer edge (0 = hidden),
    // from / to = its span along the edge (screen coordinates). Its menus grow out of it.
    property var dockSpans: ({})
    function setDockSpan(screenName: string, sp: var): void {
        const d = Object.assign({}, dockSpans);
        d[screenName] = sp;
        dockSpans = d;
    }
    // dock menus drawing the dock's shape with theirs (modules/dock/DockMerge.qml): key → screen;
    // the dock of such a screen drops its own surface meanwhile
    property var dockMerges: ({})
    // a menu that grows out of this screen's dock but isn't the dock's own (the desktop menu): the
    // dock shows meanwhile
    property string dockHold: ""
    function setDockMerge(key: string, screenName: string): void {
        const d = Object.assign({}, dockMerges);
        if (screenName) d[key] = screenName; else delete d[key];
        dockMerges = d;
    }
    function dockMergedOn(screenName: string): bool {
        for (const k in dockMerges) if (dockMerges[k] === screenName) return true;
        return false;
    }
    // 6.136.1: the windows of a dock app, shown while its icon is hovered (modules/dock/DockWindows.qml):
    // { item, x, screen } — x along the dock (screen coordinates) — or null; iconHovered: the pointer is
    // still on that icon (the preview stays while it is on the icon or on the preview)
    property var winPreview: null
    property bool winPreviewIcon: false
    // the last picture of each window a preview showed (a grab result: .url), for the Alt+Tab switcher —
    // kept only for windows still open
    property var winShots: ({})
    function putWinShot(id: int, shot: var): void {
        const open = new Set(Niri.windows.map(w => w.id)), d = {};
        for (const k in winShots) if (open.has(Number(k))) d[k] = winShots[k];
        d[id] = shot;
        winShots = d;
    }
    // 6.136.2: the same for a taskbar button on the bar (modules/bar/BarWindows.qml): { id, x, screen }
    property var barPreview: null
    property bool barPreviewIcon: false
    function hoverBarWindow(id: int, x: real, screenName: string): void {
        barPreview = { id, x, screen: screenName };
        barPreviewIcon = true;
    }
    function hoverDockApp(item: var, x: real, screenName: string): void {
        winPreview = { item, x, screen: screenName };
        winPreviewIcon = true;
    }
    // 6.86.2: the apps behind the dock's "…" button (6.86.3: a folder's) — dockItem.items
    // 6.86.5: a folder opened by hovering it (closes when the pointer leaves it and the popup); a click
    // on it then keeps it open
    property bool dockPopupHover: false
    property bool dockFolderHover: false
    function hoverDockFolder(item: var, x: real, screenName: string): void {
        if (openPanel === "dockpopup" && dockItem?.appId === item?.appId) return;
        if (openPanel !== "" && openPanel !== "dockpopup") return;   // (another panel open: leave it)
        dockItem = item; dockX = x; panelScreen = screenName;
        dockPopupHover = true;
        openPanel = "dockpopup";
    }
    // a new folder: its popup opened with the name being edited
    property bool dockPopupRename: false
    function renameDockFolder(item: var, x: real, screenName: string): void {
        dockItem = item; dockX = x; panelScreen = screenName;
        dockPopupHover = false; dockPopupRename = true;
        openPanel = "dockpopup";
    }
    function showDockPopup(item: var, x: real, screenName: string): void {
        if (openPanel === "dockpopup" && dockItem?.appId === item?.appId && dockPopupHover) { dockPopupHover = false; return; }
        dockPopupHover = false;
        if (openPanel === "dockpopup" && dockItem?.appId === item?.appId) { close(); return; }
        dockItem = item;
        dockX = x;
        panelScreen = screenName;
        openPanel = "dockpopup";
    }

    // Screen-share menu (5.76): opened from the bar's privacy chip while a screencast runs
    property real castX: 0
    function showCastMenu(x: real, screenName: string): void {
        castX = x;
        panelScreen = screenName;
        openPanel = "castmenu";
    }
    // 6.58 / 6.60.1: the menu of a workspace on the bar — rename, close / kill its windows
    // (modules/bar/WsRename.qml; shares castX). id: the niri workspace id right-clicked
    property int wsMenuId: -1
    function showWsRename(x: real, screenName: string, id: int): void {
        castX = x;
        wsMenuId = id;
        panelScreen = screenName;
        openPanel = "wsrename";
    }
    // Right-click menu of a window chip on the bar (modules/bar/WinMenu.qml; shares castX)
    property int winMenuId: -1
    function showWinMenu(x: real, screenName: string, id: int): void {
        castX = x;
        winMenuId = id;
        panelScreen = screenName;
        openPanel = "winmenu";
    }
    // 6.62: the user's right-click menu of a bar module (modules/bar/BarMenu.qml; bar.actions.<mod>.menu,
    // lib/baractions.js; shares castX)
    property string barMenuMod: ""
    function showBarMenu(x: real, screenName: string, mod: string): void {
        castX = x;
        barMenuMod = mod;
        panelScreen = screenName;
        openPanel = "barmenu";
    }

    // Liquid merge between open drawers and the floating bar (frameless styles):
    // bar groups report their x-range, open top drawers report theirs.
    property var barGroups: ({})      // "screen|side" → { screen, x0, x1 }
    property var drawerSpans: ({})    // drawer key → { screen, x0, x1 }
    function setBarGroup(key: string, g: var): void {
        const cur = barGroups[key];
        if (g && cur && cur.x0 === g.x0 && cur.x1 === g.x1 && cur.screen === g.screen) return;
        const m = Object.assign({}, barGroups);
        if (g) m[key] = g; else delete m[key];
        barGroups = m;
    }
    function setDrawerSpan(key: string, sp: var): void {
        const cur = drawerSpans[key];
        if (!sp && !cur) return;
        if (sp && cur && cur.x0 === sp.x0 && cur.x1 === sp.x1 && cur.screen === sp.screen) return;
        const m = Object.assign({}, drawerSpans);
        if (sp) m[key] = sp; else delete m[key];
        drawerSpans = m;
    }
    function groupMerged(screenName: string, x0: real, x1: real): bool {
        for (const k in drawerSpans) {
            const d = drawerSpans[k];
            if (d.screen === screenName && d.x0 < x1 && d.x1 > x0) return true;
        }
        return false;
    }
    function close(): void {
        openPanel = "";
    }
}
