import QtQuick
import Quickshell
import Quickshell.Wayland
import Quickshell.Wayland._BackgroundEffect
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/dock.js" as D
import "../../lib/edgeshape.js" as Edge

// Dock: pinned + running apps on one screen edge (dock.position, never the bar's edge).
// With autoHide it slides away and returns when the pointer touches that edge.
Variants {
    model: {
        if (!Config.get("dock.enabled", true))
            return [];
        const only = Config.screensOf("dock");
        // (none of the chosen screens connected: every screen)
        const names = Edge.allowedScreens(only, Quickshell.screens.map(s => s.name));
        return Quickshell.screens.filter(s => names.indexOf(s.name) >= 0);
    }

    PanelWindow {
        id: win

        required property ShellScreen modelData
        readonly property string edge: Theme.dockEdgeFor((modelData?.name ?? ""))   // this screen's own dock edge
        readonly property bool vert: edge === "left" || edge === "right"
        readonly property bool far: edge === "bottom" || edge === "right"   // hides toward +x/+y
        readonly property bool autoHide: Config.forScreen("dock", (modelData?.name ?? ""), "autoHide", true) || Focus.hidesBars   // (focus mode, 5.54)
        // dock.smartHide: shown while this output's workspace is empty, hidden over windows.
        readonly property bool desktopEmpty: {
            const ws = Niri.workspaces.find(w => w.output === (modelData?.name ?? "") && w.is_active);
            return !ws || Niri.windowsOn(ws.id).length === 0;
        }
        // A full-height drawer covering a bottom/top dock on this screen: the dock steps aside.
        readonly property real dockX0: ((modelData?.width ?? 0) - dockW) / 2
        readonly property bool coveredByDrawer: {
            if (vert) return false;
            const d = ShellState.drawerSpans;
            for (const k in d) if (d[k].screen === (modelData?.name ?? "") && d[k].full && d[k].x0 < dockX0 + dockW && d[k].x1 > dockX0) return true;
            return false;
        }
        readonly property bool wantShown: !coveredByDrawer && (!autoHide || hover.hovered || (Config.forScreen("dock", (modelData?.name ?? ""), "smartHide", false) && desktopEmpty) || ((ShellState.openPanel === "dockmenu" || ShellState.openPanel === "dockpopup") && ShellState.panelScreen === (modelData?.name ?? "")) || ShellState.dockHold === (modelData?.name ?? ""))
        property bool revealed: wantShown
        onWantShownChanged: { if (wantShown) { hideDelay.stop(); revealed = true; } else hideDelay.restart(); }
        Timer { id: hideDelay; interval: Config.forScreen("dock", (modelData?.name ?? ""), "autoHideDelay", 400); onTriggered: win.revealed = win.wantShown }
        // this screen's pinned apps (its own list if it has one, else the common one); changes made
        // on this dock go to that same list
        readonly property var pinned: Config.forScreen("dock", (modelData?.name ?? ""), "pinned", [])
        function setPinned(v: var): void { Config.setForScreen("dock", Config.screenHas("dock", (modelData?.name ?? ""), "pinned") ? (modelData?.name ?? "") : "", "pinned", v); }
        // 6.86.3: folders (this screen's own set if it has one, like the pinned list) — their tokens in
        // the pinned list fold their apps
        readonly property var folders: Config.forScreen("dock", (modelData?.name ?? ""), "folders", {})
        readonly property var apps: D.foldFolders(D.buildItems(D.expandPinned(pinned, folders),
            D.scopeWindows(Niri.windows, Niri.workspaces, Config.forScreen("dock", (modelData?.name ?? ""), "scope", "all"), (modelData?.name ?? "")),
            { showRunning: Config.forScreen("dock", (modelData?.name ?? ""), "showRunning", true), installed: id => !!Apps.lookup(id) }),
            pinned, folders)
        // + the launcher and trash buttons (6.86.1; lib/dock.js withButtons)
        readonly property bool trashOn: Config.forScreen("dock", (modelData?.name ?? ""), "trashButton", false)
        // 6.86.2: past dock.maxItems cells (0 = what fits in 90% of the screen) the rest goes behind "…"
        readonly property int maxItems: {
            const m = Config.forScreen("dock", (modelData?.name ?? ""), "maxItems", 0);
            return m > 0 ? m : D.fitCount(vert ? (modelData?.height ?? 0) : (modelData?.width ?? 0), cell);
        }
        readonly property var items: D.withOverflow(D.withButtons(apps, { launcher: Config.forScreen("dock", (modelData?.name ?? ""), "launcherButton", false),
                                                            trash: trashOn, trashCount: trashOn ? Trash.count : 0 }), maxItems)
        readonly property bool showBackground: Config.forScreen("dock", (modelData?.name ?? ""), "background", true)
        // dock.style: auto | floating | attached | flat | glass | compact (lib/dock.js dockLook)
        readonly property var look: D.dockLook(Config.forScreen("dock", (modelData?.name ?? ""), "style", "auto"), Theme.frameOn)
        readonly property bool floatingDock: look.floating
        readonly property int iconSize: Math.round(Config.forScreen("dock", (modelData?.name ?? ""), "iconSize", 30) * look.scale)
        readonly property real magnify: Config.forScreen("dock", (modelData?.name ?? ""), "magnify", 1.7)
        // Attached dock: a big panel radius on a ~40px-thick dock turns corner + concave ear into
        // one S-shaped blob. Keep both small and proportional to the dock thickness.
        readonly property real r: look.square ? 0 : Math.round(Math.min(Theme.panelRadius, 12, dockT * 0.28))
        readonly property real inset: Theme.insetsFor((modelData?.name ?? ""))[edge]
        readonly property real gap: floatingDock ? Theme.bar.margin : 0
        // along = the edge's direction, thick = across it
        readonly property real dockL: (vert ? grid.implicitHeight : grid.implicitWidth) + 12
        readonly property real dockT: (vert ? grid.implicitWidth : grid.implicitHeight) + 4
        readonly property real dockW: vert ? dockT : dockL
        readonly property real dockH: vert ? dockL : dockT
        readonly property real cell: iconSize + 12
        // the dock as drawn, for its menus to grow out of (ShellState.dockSpans)
        readonly property real alongX0: ((vert ? (modelData?.height ?? 0) : (modelData?.width ?? 0)) - dockL) / 2
        // (+ one cell's step and the items drawn: an app dragged out of a folder popup lands between them)
        readonly property var span: ({ reach: dockT + inset + gap, from: alongX0, to: alongX0 + dockL, shown: revealed, edge: edge,
                                       step: cell + 2, ids: items.map(i => i.appId) })
        onSpanChanged: ShellState.setDockSpan(modelData?.name ?? "", span)
        Component.onCompleted: ShellState.setDockSpan(modelData?.name ?? "", span)
        Component.onDestruction: ShellState.setDockSpan(modelData?.name ?? "", null)
        // a pinned icon being dragged: its index and how many cells it has moved
        property int dragFrom: -1
        property int dragBy: 0
        property int dropOnto: -1   // 6.86.5: the folder an app would be dropped into (its index; -1 none)

        screen: modelData
        color: "transparent"
        visible: items.length > 0
        WlrLayershell.namespace: "sell-dock"
        // Top as the drawers (a launcher over the dock covers it); Overlay only while a menu of its own
        // (layer Top) draws its shape merged with theirs (DockMerge), so its icons lie on that shape
        WlrLayershell.layer: merged && !Niri.fullscreenOn(modelData?.name ?? "") ? WlrLayer.Overlay : WlrLayer.Top
        // a menu draws this dock's surface with its own (one outline, as a drawer with the bar)
        readonly property bool merged: ShellState.dockMergedOn(modelData?.name ?? "")
        exclusionMode: ExclusionMode.Ignore
        anchors.top: edge === "top"
        anchors.bottom: edge === "bottom"
        anchors.left: edge === "left"
        anchors.right: edge === "right"
        // true once the dock rests in place (a short pause after the slide)
        property bool settled: true
        Timer { id: settleTimer; interval: 60; onTriggered: win.settled = slider.atRest }
        onRevealedChanged: { settled = false; settleTimer.restart(); }
        // Fixed window length (room for the fully magnified row): sizing it from the live row
        // resized the layer surface on every frame while icons zoomed — the dock stuttered.
        readonly property real restLen: items.length * (cell + 2) + 12
        readonly property real zoomRoom: (magnify - 1) * cell * 3
        readonly property real winLen: Math.ceil(restLen + zoomRoom + r * 2 + 24)
        // + room for magnified icons and the name tooltip (beside the dock on a vertical one)
        readonly property real winThick: dockT + inset + gap + (magnify - 1) * iconSize + (vert ? 200 : 50)
        implicitWidth: vert ? winThick : winLen
        implicitHeight: vert ? winLen : winThick
        mask: Region {
            item: win.revealed ? hitArea : strip
        }
        // Frosted glass: niri blurs what is behind the dock surface (ext-background-effect).
        // blur only while settled: the region doesn't track the sliding panel
        BackgroundEffect.blurRegion: Config.forScreen("dock", (modelData?.name ?? ""), "blur", true) && win.showBackground && !win.merged && win.revealed && slider.atRest
            ? dock.blurShape : null   // the dock as drawn (attached: square edge corners + ears)

        // Dock plus everything between it and the screen edge (no hover flicker).
        Item {
            id: hitArea
            readonly property real t: win.dockT + win.inset + win.gap
            width: win.vert ? t : win.dockW
            height: win.vert ? win.dockH : t
            x: win.vert ? (win.edge === "right" ? parent.width - width : 0) : (parent.width - width) / 2
            y: win.vert ? (parent.height - height) / 2 : (win.edge === "bottom" ? parent.height - height : 0)
        }
        Item {
            id: strip
            // only the very screen edge reveals the dock (never covers a bar)
            width: win.vert ? 3 : win.dockW
            height: win.vert ? win.dockH : 3
            x: win.vert ? (win.edge === "right" ? parent.width - width : 0) : (parent.width - width) / 2
            y: win.vert ? (parent.height - height) / 2 : (win.edge === "bottom" ? parent.height - height : 0)
        }

        HoverHandler {
            id: hover
        }

        // Show/hide like the bar: the panel stays open and the whole dock slides off the edge.
        Item {
            id: slider
            readonly property real t: win.dockT + win.gap
            width: win.vert ? t : parent.width
            height: win.vert ? parent.height : t
            // resting position against the edge, and the hidden offset beyond it
            readonly property real rest: win.far ? (win.vert ? parent.width : parent.height) - t - win.inset : win.inset
            readonly property real away: win.revealed ? 0 : (t + win.inset + 6) * (win.far ? 1 : -1)
            readonly property real pos: rest + away
            readonly property bool atRest: (win.vert ? x : y) === rest
            x: win.vert ? pos : 0
            y: win.vert ? 0 : pos
            Behavior on x { NumberAnimation { duration: Math.round(220 * Theme.animScale); easing.type: Easing.OutCubic } }
            Behavior on y { NumberAnimation { duration: Math.round(220 * Theme.animScale); easing.type: Easing.OutCubic } }
            onXChanged: settleTimer.restart()
            onYChanged: settleTimer.restart()

            EdgePanel {
                id: dock
                edges: [win.edge]
                useInsets: false
                clip: false
                r: win.r
                floating: win.floatingDock
                // as see-through as the bar and the panels (one setting: Appearance → Độ trong suốt)
                fillColor: !win.showBackground || win.merged ? "transparent" : Theme.frameColor
                floatRadius: win.look.square ? 0 : 16
                floatShadow: win.showBackground && !win.merged
                borderOpacity: win.showBackground && !win.merged ? win.look.border : 0
                open: true
                padding: 0
                panelWidth: win.dockW
                panelHeight: win.dockH

                Grid {
                    id: grid

                    anchors.centerIn: parent
                    columns: win.vert ? 1 : Math.max(1, win.items.length)
                    spacing: 2
                    // Pointer position converted to the rest layout (the row is centred and grows
                    // while zooming).
                    readonly property real restLen: win.items.length * (win.cell + spacing) - spacing
                    readonly property real restOffset: ((win.vert ? height : width) - restLen) / 2

                    HoverHandler { id: rowHover }

                    Repeater {
                        model: ScriptModel {
                            objectProp: "appId"
                            values: win.items
                        }

                        DockItem {
                            required property int index
                            edge: win.edge
                            screenName: (win.modelData?.name ?? "")
                            size: win.iconSize
                            magnify: win.magnify
                            // its place in the pinned list (the launcher button sits before it; an
                            // uninstalled pinned app is not drawn)
                            readonly property int pinIndex: win.pinned.indexOf(modelData.appId)
                            onReorder: steps => win.setPinned(D.movePinned(win.pinned, modelData.appId, pinIndex + steps))
                            // 6.86.5: an app dropped onto a folder goes into it (onto anything else: a reorder)
                            readonly property bool canFold: modelData.kind === "app" || !modelData.kind
                            function action(f: real): var { return D.dropAction(f, n => win.items[index + n]?.kind ?? "", canFold); }
                            // where it would land (6.86.5: dropAction — a folder's near side moves nothing): the
                            // others step aside by that much, only among the pinned apps (where a drop can land)
                            onDragAt: f => {
                                const a = action(f), last = Math.max(0, win.pinned.length - 1);
                                win.dropOnto = a.kind === "fold" ? index + a.by : -1;
                                win.dragBy = a.kind === "move" ? Math.max(-pinIndex, Math.min(last - pinIndex, a.by)) : 0;
                            }
                            onDropAt: f => {
                                const a = action(f), t = win.items[index + a.by];
                                win.dropOnto = -1;
                                if (a.kind === "fold") {
                                    const r = D.addToFolder(win.pinned, win.folders, modelData.appId, t.name);
                                    win.setPinned(r.pinned);
                                    Config.setForScreen("dock", Config.screenHas("dock", (win.modelData?.name ?? ""), "folders") ? (win.modelData?.name ?? "") : "", "folders", r.folders);
                                } else if (a.kind === "move") reorder(a.by);
                            }
                            dropTarget: win.dropOnto === index
                            overFolder: win.dropOnto >= 0 && win.dragFrom === index
                            onDragSteps: steps => { win.dragFrom = dragging ? index : -1; if (!dragging) { win.dragBy = 0; win.dropOnto = -1; } }
                            animateShift: win.dragFrom >= 0 || !!ShellState.dockOutSlot
                            // the icons between the dragged one and where it would land step aside
                            shift: {
                                // an app dragged out of a folder popup: the icons part around the gap it would land in
                                const o = ShellState.dockOutSlot;
                                if (o && o.screen === (win.modelData?.name ?? "")) return index < o.slot ? -step / 2 : step / 2;
                                const f = win.dragFrom, t = f + win.dragBy;
                                if (f < 0 || index === f || win.dropOnto >= 0) return 0;
                                if (t > f && index > f && index <= t) return -step;
                                if (t < f && index < f && index >= t) return step;
                                return 0;
                            }
                            // no magnification while the dock is still sliding in: zooming under the
                            // pointer during the slide made the reveal look jerky
                            // (nor while a menu is merged with the dock: the zoom and the name would cover it)
                            merged: win.merged
                            pointer: rowHover.hovered && win.settled && win.dragFrom < 0 && !win.merged ? (win.vert ? rowHover.point.position.y : rowHover.point.position.x) - grid.restOffset : -1
                            // Rest-layout centre (all cells at rest size), independent of the zoom.
                            restCenter: (index + 0.5) * (cell + grid.spacing)
                        }
                    }
                }
            }
        }
    }
}
