import QtQuick
import QtQuick.Effects
import Quickshell
import Quickshell.Widgets
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/dock.js" as D

// One dock app. Left click: focus (cycles windows) or launch · Middle: new instance · Right: menu.
// Icons magnify towards the pointer (neighbours grow a little), growing away from the dock's edge.
Item {
    id: root

    required property var modelData
    property string edge: "bottom"             // the dock's screen edge
    readonly property bool vert: edge === "left" || edge === "right"
    property real pointer: -1                  // pointer along the dock, in the rest layout; -1 = none
    property bool merged: false                // a dock menu is drawn merged with the dock: no name tooltip
    // 6.86.1: "app", or one of the dock's own buttons: "launcher" | "trash" (lib/dock.js withButtons)
    readonly property string kind: modelData.kind ?? "app"
    readonly property bool isApp: kind === "app"
    readonly property var entry: isApp ? Apps.lookup(modelData.appId) : null
    readonly property int count: modelData.windows.length
    // the number on the icon: windows of an app (2+), items in the trash (1+)
    readonly property int badgeCount: kind === "trash" ? (modelData.count ?? 0) : isApp && count > 1 ? count : 0
    readonly property string label: kind === "launcher" ? I18n.tr("Ứng dụng")
        : kind === "overflow" ? I18n.tr("%1 ứng dụng khác").arg(modelData.items?.length ?? 0)
        : kind === "folder" ? (modelData.name ?? "")
        : kind === "trash" ? (badgeCount > 0 ? I18n.tr("Thùng rác") + " · " + badgeCount : I18n.tr("Thùng rác trống"))
        : (entry?.name ?? modelData.appId)
    property string screenName: ""          // the dock's screen (its own settings), "" = common
    property int size: Config.forScreen("dock", screenName, "iconSize", 30)
    property real magnify: Config.forScreen("dock", screenName, "magnify", 1.7)
    // Drag a pinned icon along the dock to reorder: `reorder(steps)` on drop (cells moved).
    property real step: cell + 2                // one cell + the row spacing, at rest size
    property bool dragging: false
    property real dragDelta: 0
    property real pressAt: 0
    property real shift: 0                      // set by the dock: make room for a dragged icon
    signal reorder(int steps)
    signal dragSteps(int steps)                 // live: how many cells the dragged icon has moved
    signal dragAt(real cells)                   // live: how far the dragged icon is, in cells (6.86.5)
    signal dropAt(real cells)                   // released there (the dock decides: into a folder, or a move)
    property bool dropTarget: false             // an app would be dropped into this folder
    property bool overFolder: false             // this icon, dragged, is over a folder (see-through: the folder shows)
    onDraggingChanged: if (!dragging) dragSteps(0)   // tells the dock the drag is over
    z: dragging ? 10 : 0
    // window coordinate along the dock (the window doesn't move; the icon does while dragged)
    function along(m: var): real {
        const g = mouse.mapToItem(null, m.x, m.y);
        return vert ? g.y : g.x;
    }
    readonly property real offset: dragging ? dragDelta : shift
    property bool animateShift: true            // off once the drop has reordered the icons
    Behavior on shift { enabled: Theme.animScale > 0 && root.animateShift; NumberAnimation { duration: Math.round(140 * Theme.animScale); easing.type: Easing.OutCubic } }
    transform: Translate { x: root.vert ? 0 : root.offset; y: root.vert ? root.offset : 0 }
    readonly property real cell: size + 12
    // Squared-cosine falloff around the pointer: the hovered icon pops, neighbours
    // fall back to rest quickly. Measured against the rest layout so it doesn't feed back.
    property real restCenter: 0
    readonly property real zoom: {
        if (dragging) return Math.max(1, magnify);   // a held/dragged icon stays big
        if (pointer < 0 || magnify <= 1) return 1;
        const d = Math.min(1, Math.abs(pointer - restCenter) / (cell * 1.6));
        const c = Math.cos(d * Math.PI / 2);
        return 1 + (magnify - 1) * c * c;
    }
    // Focused app at full size, others slightly smaller and dimmer.
    readonly property real restScale: modelData.focused || count === 0 ? 1 : 0.88
    // The cell widens with the zoom so neighbours spread apart instead of overlapping.
    property real len: dragging ? cell : cell * (1 + (zoom - 1) * 0.85)
    width: vert ? size + 16 : len
    height: vert ? len : size + 16
    Behavior on len { enabled: Theme.animScale > 0; NumberAnimation { duration: Math.round(90 * Theme.animScale); easing.type: Easing.OutCubic } }

    function launch(): void {
        // with the login shell's environment (roadmap 2.4.1). No desktop entry → nothing to start: the
        // app_id is the client's own name, not a program to run (audit 9 R1-L9, R2-M2)
        if (entry) Apps.exec(entry, null);
    }

    // Focused app: soft highlight behind the icon
    StyledRect {
        anchors.centerIn: icon
        width: icon.width + 8
        height: width
        radius: Theme.rounding.normal
        color: Qt.alpha(Theme.colors.m3primary, 0.18)
        visible: root.modelData.focused
    }

    // 6.3: a window of this app asks for attention (niri is_urgent): an error-tinted halo that
    // breathes (still under reduced motion); a click goes to that window first (lib/dock.js pickWindow)
    StyledRect {
        id: urgentHalo
        anchors.centerIn: icon
        width: icon.width + 10
        height: width
        radius: Theme.rounding.normal
        visible: root.modelData.urgent ?? false
        color: Qt.alpha(Theme.colors.m3error, 0.28)
        border.width: 2
        border.color: Theme.colors.m3error
        SequentialAnimation on opacity {
            running: urgentHalo.visible && !Theme.calm
            loops: Animation.Infinite
            NumberAnimation { to: 0.35; duration: Theme.duration("large"); easing.type: Easing.InOutSine }
            NumberAnimation { to: 1; duration: Theme.duration("large"); easing.type: Easing.InOutSine }
            onStopped: urgentHalo.opacity = 1
        }
    }

    IconImage {
        id: icon
        // sits against the dock's edge side and grows away from it
        x: root.vert ? (root.edge === "left" ? 9 : parent.width - width - 9) : (parent.width - width) / 2
        y: root.vert ? (parent.height - height) / 2 : (root.edge === "top" ? 9 : parent.height - height - 9)
        implicitSize: root.size
        scale: root.zoom * (root.dragging ? 1 : root.restScale)
        opacity: root.overFolder ? 0.45 : root.modelData.focused || root.zoom > 1.05 ? 1 : 0.88
        transformOrigin: ({ bottom: Item.Bottom, top: Item.Top, left: Item.Left, right: Item.Right })[root.edge] ?? Item.Bottom
        layer.enabled: true
        layer.effect: MultiEffect { shadowEnabled: true; shadowColor: Qt.rgba(0, 0, 0, 0.45); shadowBlur: 0.6; shadowVerticalOffset: 2 }
        source: root.isApp ? Icons.path(root.entry?.icon ?? root.modelData.appId, "application-x-executable") : ""
        Behavior on scale { enabled: Theme.animScale > 0; NumberAnimation { duration: Math.round(120 * Theme.animScale); easing.type: Easing.OutCubic } }
    }

    // 6.86.3: a folder — a rounded tile with its first four app icons, zoomed like an app icon
    StyledRect {
        visible: root.kind === "folder"
        x: icon.x; y: icon.y
        width: icon.width; height: icon.height
        // an app dragged over it: it grows (the drop goes in), back once the app moves on
        scale: icon.scale * (root.dropTarget ? 1.3 : 1)
        Behavior on scale { enabled: Theme.animScale > 0; NumberAnimation { duration: Math.round(140 * Theme.animScale); easing.type: Easing.OutBack } }
        transformOrigin: icon.transformOrigin
        radius: Math.round(width * 0.28)
        color: root.dropTarget ? Qt.alpha(Theme.colors.m3primary, 0.35) : Qt.alpha(Theme.colors.m3surfaceContainerHighest, 0.9)
        border.width: root.dropTarget ? 2 : 1
        border.color: root.dropTarget ? Theme.colors.m3primary : Qt.alpha(Theme.colors.m3outline, 0.4)
        Grid {
            anchors.centerIn: parent
            columns: 2
            spacing: Math.max(1, Math.round(parent.width * 0.06))
            Repeater {
                model: root.kind === "folder" ? (root.modelData.items ?? []).slice(0, 4) : []
                IconImage {
                    required property var modelData
                    implicitSize: Math.round(root.size * 0.38)
                    source: Icons.path(Apps.lookup(modelData.appId)?.icon ?? modelData.appId, "application-x-executable")
                }
            }
        }
    }

    // The launcher / trash / "…" button: a round tile with a symbol, zoomed like an app icon
    StyledRect {
        visible: !root.isApp && root.kind !== "folder"
        x: icon.x; y: icon.y
        width: icon.width; height: icon.height
        scale: icon.scale
        transformOrigin: icon.transformOrigin
        radius: width / 2
        color: Theme.colors.m3surfaceContainerHighest
        border.width: 1
        border.color: Qt.alpha(Theme.colors.m3outline, 0.4)
        MaterialIcon {
            anchors.centerIn: parent
            icon: root.kind === "launcher" ? "apps" : root.kind === "overflow" ? "more_horiz" : "delete"   // (trash: filled when it holds something)
            fill: root.kind === "trash" && root.badgeCount > 0 ? 1 : 0
            font.pixelSize: Math.round(parent.width * 0.6)
            color: Theme.colors.m3onSurface
        }
    }

    // Window count badge (2+) / items in the trash, rides on the icon's top-right corner
    StyledRect {
        visible: root.badgeCount > 0 && (root.kind === "trash" || Config.forScreen("dock", root.screenName, "badges", true))
        readonly property real d: Math.max(12, Math.min(20, root.size * 0.42))
        width: Math.max(d, badge.implicitWidth + 6)
        height: d
        radius: d / 2
        // the scaled icon's top-right corner
        readonly property real vx: icon.x + icon.width * (root.edge === "left" ? 0 : root.edge === "right" ? 1 - icon.scale : (1 - icon.scale) / 2)
        readonly property real vy: icon.y + icon.height * (root.edge === "top" ? 0 : root.edge === "bottom" ? 1 - icon.scale : (1 - icon.scale) / 2)
        x: vx + icon.width * icon.scale - width * 0.7
        y: vy - height * 0.3
        color: Theme.colors.m3primary
        border.width: 2
        border.color: Theme.colors.m3surface
        StyledText { id: badge; anchors.centerIn: parent; text: root.badgeCount > 99 ? "99+" : root.badgeCount; font.pixelSize: parent.d * 0.62; font.weight: Font.Bold; color: Theme.colors.m3onPrimary }
    }

    // Running indicator: dot (running) / short bar (focused) — dock.indicators
    StyledRect {
        visible: root.count > 0 && Config.forScreen("dock", root.screenName, "indicators", true)
        // on the screen-edge side of the icon
        readonly property real l: root.modelData.focused ? 14 : 4
        width: root.vert ? 4 : l
        height: root.vert ? l : 4
        x: root.vert ? (root.edge === "left" ? 2 : parent.width - width - 2) : (parent.width - width) / 2
        y: root.vert ? (parent.height - height) / 2 : (root.edge === "top" ? 2 : parent.height - height - 2)
        radius: 2
        color: root.modelData.focused ? Theme.colors.m3primary : Qt.alpha(Theme.colors.m3onSurface, 0.6)
        Behavior on width { Anim { kind: "fastSpatial" } }
        Behavior on height { Anim { kind: "fastSpatial" } }
    }

    // The dock window is centred along its edge: the icon's centre as a screen coordinate along it
    // (where the menu / popup opens).
    function alongScreen(): real {
        const p = root.mapToItem(null, root.width / 2, root.height / 2);
        const w = QsWindow.window;
        return root.vert ? ((w?.screen?.height ?? 0) - (w?.height ?? 0)) / 2 + p.y
                         : ((w?.screen?.width ?? 0) - (w?.width ?? 0)) / 2 + p.x;
    }

    MouseArea {
        id: mouse
        anchors.fill: parent
        hoverEnabled: true
        acceptedButtons: Qt.LeftButton | Qt.MiddleButton | Qt.RightButton
        cursorShape: root.dragging ? Qt.ClosedHandCursor : Qt.PointingHandCursor
        preventStealing: root.dragging
        onPressed: m => { root.pressAt = root.along(m); }
        onPositionChanged: m => {
            if (!pressed || !(root.isApp || root.kind === "folder") || !root.modelData.pinned || m.buttons !== Qt.LeftButton) return;
            const d = root.along(m) - root.pressAt;
            if (!root.dragging && Math.abs(d) > 8) {
                root.dragging = true;
                // a folder dragged away: its popup (opened beside where it was) closes
                if (ShellState.openPanel === "dockpopup" && ShellState.dockItem?.appId === root.modelData.appId) ShellState.close();
            }
            if (root.dragging) {
                root.dragDelta = d;
                root.dragSteps(Math.round(d / root.step));
                root.dragAt(d / root.step);
            }
        }
        onReleased: {
            if (!root.dragging) return;
            const cells = root.dragDelta / root.step;
            root.dragDelta = 0;
            // the click that ends a drag is not a click
            Qt.callLater(() => { root.dragging = false; });
            root.dropAt(cells);
        }
        // the compositor took the pointer away mid-drag (overview, a hot spot…): drop nothing
        onCanceled: { root.dragDelta = 0; root.dragging = false; root.dragAt(0); }
        onClicked: m => {
            if (root.dragging) return;
            if (root.kind === "launcher") {
                if (ShellState.openPanel === "launcher") ShellState.close(); else ShellState.openLauncher("");
                return;
            }
            if (root.kind === "overflow" || root.kind === "folder") { ShellState.showDockPopup(root.modelData, root.alongScreen(), QsWindow.window?.screen?.name ?? ""); return; }
            if (root.kind === "trash" && m.button !== Qt.RightButton) { Trash.open(); return; }
            if (m.button === Qt.RightButton) {
                ShellState.showDockMenu(root.modelData, root.alongScreen(), QsWindow.window?.screen?.name ?? "");
            } else if (m.button === Qt.MiddleButton || root.count === 0) {
                root.launch();
            } else {
                const id = D.pickWindow(root.modelData, Niri.focusedWindow?.id ?? -1);
                if (id !== null) Niri.focusWindow(id);
            }
        }
    }

    // 6.136.1: hovering an open app a moment shows its windows (modules/dock/DockWindows.qml); quicker
    // when a preview is already up (moving along the dock)
    Timer {
        id: previewDelay
        interval: ShellState.winPreview ? 120 : 450
        onTriggered: {
            if (!mouse.containsMouse || !root.isApp || root.count === 0 || root.dragging || mouse.pressed || ShellState.openPanel !== "") return;
            if (!Config.get("dock.windowPreviews", true)) return;
            ShellState.hoverDockApp(root.modelData, root.alongScreen(), QsWindow.window?.screen?.name ?? "");
        }
    }
    // 6.86.5: hovering a folder a moment opens it
    Timer {
        id: folderDelay
        interval: 280
        onTriggered: if (mouse.containsMouse && root.kind === "folder" && !root.dragging && !mouse.pressed)
            ShellState.hoverDockFolder(root.modelData, root.alongScreen(), QsWindow.window?.screen?.name ?? "")
    }
    Connections {
        target: mouse
        function onContainsMouseChanged(): void {
            if (root.kind === "folder") {
                ShellState.dockFolderHover = mouse.containsMouse;
                if (mouse.containsMouse) folderDelay.restart(); else folderDelay.stop();
            }
            if (mouse.containsMouse) { previewDelay.restart(); return; }
            previewDelay.stop();
            if (ShellState.winPreview?.item?.appId === root.modelData.appId) ShellState.winPreviewIcon = false;
        }
        function onPressedChanged(): void { if (mouse.pressed) { previewDelay.stop(); ShellState.winPreview = null; } }
    }

    // App name beside the (magnified) icon, on the screen's side
    StyledRect {
        visible: mouse.containsMouse && !root.merged
        readonly property real reach: root.size * icon.scale + 9 + 6   // from the edge side
        x: !root.vert ? (parent.width - width) / 2 : root.edge === "left" ? reach : parent.width - reach - width
        y: root.vert ? (parent.height - height) / 2 : root.edge === "top" ? reach : parent.height - reach - height
        width: tip.implicitWidth + Theme.padding.normal * 2
        height: tip.implicitHeight + Theme.padding.small * 2
        radius: Theme.rounding.small
        color: Theme.colors.m3inverseSurface
        z: 10
        StyledText { id: tip; anchors.centerIn: parent; text: root.label; size: "small"; color: Theme.colors.m3inverseOnSurface }
    }
}
