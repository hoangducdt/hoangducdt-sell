pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/features.js" as Features
import "../lib/lock.js" as LK

Singleton {
    id: root

    property string openPanel: ""
    property double wokeAt: 0
    onOpenPanelChanged: {
        if (openPanel === "") openedByHover = false;
        if (openPanel !== "desktopmenu") { dockHold = ""; barHold = ""; }
    }

    property bool openedByHover: false
    property int barHovers: 0
    property int panelHovers: 0
    function barHover(on: bool): void { barHovers = Math.max(0, barHovers + (on ? 1 : -1)); }
    function panelHover(on: bool): void { panelHovers = Math.max(0, panelHovers + (on ? 1 : -1)); }
    readonly property bool hoverAway: openedByHover && barHovers === 0 && panelHovers === 0
    onHoverAwayChanged: if (hoverAway) hoverClose.restart(); else hoverClose.stop()
    Timer { id: hoverClose; interval: 450; onTriggered: if (root.hoverAway) root.close() }
    function hoverOpen(isOpen: bool, open: var): void {
        if (isOpen || locked || settingsOpen) return;
        const was = openPanel;
        open();
        if (was === "") openedByHover = openPanel !== "";
    }
    function pinHovered(name: string): bool {
        if (openPanel === name && openedByHover) { openedByHover = false; return true; }
        return false;
    }
    property string panelScreen: ""
    property string launcherPrefix: ""
    property bool settingsOpen: false
    property bool lockSecure: false
    property bool locked: false
    property bool magnified: false
    property real lockedAt: 0
    property string lockReason: ""
    function lock(): void { if (!locked) lockReason = ""; _lock(); }
    function lockIdle(): void { if (!locked) lockReason = "idle"; _lock(); }
    function _lock(): void {
        close();
        if (locked) return;
        if (magnified || Config.get("lockScreen.screenshot", false) !== true) { locked = true; return; }
        if (lockShooter.running) return;
        lockShooter.stamp = Date.now();
        lockShooter.command = LK.shotArgv(lockShotBase, lockShooter.stamp, Quickshell.screens.map(s => s.name));
        lockShooter.running = true;
        lockShotLate.restart();
    }
    readonly property string lockShotBase: Paths.runtimeDir + "/" + Paths.appName + "-lockshot"
    property real lockShotStamp: 0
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
    property string settingsQuery: ""
    property string settingsPage: ""
    property string syspanelPage: ""

    property string networkMode: "wifi"

    function openNetwork(mode: string): void {
        if (networkMode === mode && pinHovered("network")) return;
        if (openPanel === "network" && networkMode === mode) { openPanel = ""; return; }
        networkMode = mode ?? "wifi";
        openPanel = "network";
    }

    function openSyspanel(page: string): void {
        if (page === "wifi" || page === "bluetooth") { openNetwork(page); return; }
        if (syspanelPage === page && pinHovered("syspanel")) return;
        if (openPanel === "syspanel" && syspanelPage === page) { openPanel = ""; return; }
        syspanelPage = page ?? "";
        openPanel = "";
        openPanel = "syspanel";
    }

    function openLauncher(prefix: string): void {
        launcherPrefix = prefix ?? "";
        openPanel = "launcher";
    }

    property int dashboardTab: 0
    function openDashboard(tab: int): void {
        if (!Features.panelOn(Config.get("features", {}), "dashboard")) return;
        if (dashboardTab === tab && pinHovered("dashboard")) return;
        if (openPanel === "dashboard" && dashboardTab === tab) { openPanel = ""; return; }
        dashboardTab = tab;
        openPanel = "dashboard";
    }

    property int quickTab: -1
    property string quickCode: ""
    property bool quickPower: false
    function toggle(name: string, screenName: string): void {
        if (!Features.panelOn(Config.get("features", {}), name)) return;
        if (name === "media") { openDashboard(1); return; }
        if (name === "docker") { openDashboard(6); return; }
        if (pinHovered(name)) return;
        if (openPanel === name) {
            openPanel = "";
        } else {
            openPanel = name;
            panelScreen = screenName ?? "";
        }
    }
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
    signal customRefresh(string id, int sig)
    signal editLockLayout()
    signal osdLevel(string icon, string image, string label, real value)
    signal osdText(string icon, string label, string value)
    property real desktopX: 0
    property var dockItem: null
    property var dockOutSlot: null
    property real dockX: 0
    function showDockMenu(item: var, x: real, screenName: string): void {
        dockItem = item;
        dockX = x;
        panelScreen = screenName;
        openPanel = "dockmenu";
    }
    property var dockSpans: ({})
    function setDockSpan(screenName: string, sp: var): void {
        const d = Object.assign({}, dockSpans);
        d[screenName] = sp;
        dockSpans = d;
    }
    property var dockMerges: ({})
    property string dockHold: ""
    property string barHold: ""
    property var barShown: ({})
    function setBarShown(screenName: string, on: bool): void {
        const d = Object.assign({}, barShown);
        d[screenName] = on;
        barShown = d;
    }
    function setDockMerge(key: string, screenName: string): void {
        const d = Object.assign({}, dockMerges);
        if (screenName) d[key] = screenName; else delete d[key];
        dockMerges = d;
    }
    function dockMergedOn(screenName: string): bool {
        for (const k in dockMerges) if (dockMerges[k] === screenName) return true;
        return false;
    }
    property var winPreview: null
    property bool winPreviewIcon: false
    property var winShots: ({})
    function putWinShot(id: int, shot: var): void {
        const open = new Set(Niri.windows.map(w => w.id)), d = {};
        for (const k in winShots) if (open.has(Number(k))) d[k] = winShots[k];
        d[id] = shot;
        winShots = d;
    }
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
    property bool dockPopupHover: false
    property bool dockFolderHover: false
    function hoverDockFolder(item: var, x: real, screenName: string): void {
        if (openPanel === "dockpopup" && dockItem?.appId === item?.appId) return;
        if (openPanel !== "" && openPanel !== "dockpopup") return;
        dockItem = item; dockX = x; panelScreen = screenName;
        dockPopupHover = true;
        openPanel = "dockpopup";
    }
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

    property real castX: 0
    function showCastMenu(x: real, screenName: string): void {
        castX = x;
        panelScreen = screenName;
        openPanel = "castmenu";
    }
    property int wsMenuId: -1
    function showWsRename(x: real, screenName: string, id: int): void {
        castX = x;
        wsMenuId = id;
        panelScreen = screenName;
        openPanel = "wsrename";
    }
    property int winMenuId: -1
    function showWinMenu(x: real, screenName: string, id: int): void {
        castX = x;
        winMenuId = id;
        panelScreen = screenName;
        openPanel = "winmenu";
    }
    property string barMenuMod: ""
    function showBarMenu(x: real, screenName: string, mod: string): void {
        castX = x;
        barMenuMod = mod;
        panelScreen = screenName;
        openPanel = "barmenu";
    }

    property var barGroups: ({})
    property var drawerSpans: ({})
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
