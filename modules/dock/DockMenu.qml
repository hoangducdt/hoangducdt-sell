import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import Quickshell.Wayland
import Quickshell.Wayland._BackgroundEffect
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/dock.js" as D

// Right-click menu of a dock app: its windows, new window, pin, close all.
// Slides out from the dock's edge beside the clicked icon.
PanelWindow {
    id: win

    readonly property bool open: ShellState.openPanel === "dockmenu" && !!ShellState.dockItem
    readonly property var item: ShellState.dockItem
    readonly property bool isTrash: item?.kind === "trash"   // 6.86.1: the dock's trash button
    readonly property var entry: item && !isTrash ? Apps.lookup(item.appId) : null
    // "Dọn sạch" asks twice (nothing comes back from an emptied trash); re-armed each time it opens
    property bool emptyArmed: false
    onOpenChanged: emptyArmed = false
    // the dock's screen: its own pinned list if it has one, else the common one
    readonly property string pinScreen: Config.screenHas("dock", ShellState.panelScreen, "pinned") ? ShellState.panelScreen : ""
    readonly property var pinnedList: Config.forScreen("dock", pinScreen, "pinned", [])
    readonly property bool pinned: item ? pinnedList.indexOf(item.appId) >= 0 : false
    // 6.86.3: dock folders (the screen's own set if it has one, like the pinned list) and the one this
    // app is in ("" = none)
    readonly property string folderScreen: Config.screenHas("dock", ShellState.panelScreen, "folders") ? ShellState.panelScreen : ""
    readonly property var folders: Config.forScreen("dock", folderScreen, "folders", {})
    readonly property var folderNames: Object.keys(folders)
    readonly property string inFolder: item && !isTrash ? D.folderOf(folders, item.appId) : ""
    function applyFolders(r: var): void {
        Config.setForScreen("dock", pinScreen, "pinned", r.pinned);
        Config.setForScreen("dock", folderScreen, "folders", r.folders);
    }

    function close(): void { ShellState.close(); }
    function act(fn: var): void { fn(); close(); }

    visible: open || card.shown
    screen: Quickshell.screens.find(s => s.name === ShellState.panelScreen) ?? Quickshell.screens[0]
    color: "transparent"
    WlrLayershell.namespace: "sell-dockmenu"
    // under the dock (Overlay): it draws the dock's shape with its own, the dock's icons on top (DockMerge)
    WlrLayershell.layer: WlrLayer.Top
    WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.OnDemand : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    // Frosted drawer when the theme is translucent (niri blurs behind the panel).
    BackgroundEffect.blurRegion: card.shown && Theme.transparency.enabled ? (merge.active ? merge.blur : card.blurShape) : null
    anchors { top: true; bottom: true; left: true; right: true }

    MouseArea { anchors.fill: parent; onClicked: win.close() }
    Shortcut { sequence: "Escape"; enabled: win.open; onActivated: win.close() }

    DockMerge { id: merge; panelCard: card }

    EdgePanel {
        id: card
        drawShape: !merge.active
        edges: [Theme.dockEdgeFor(ShellState.panelScreen)]   // that screen's own dock edge
        align: "at"
        at: ShellState.dockX   // centred on the clicked icon (the merged outline may reach past the dock)
        // out of the dock's outer edge, joined to it (not from the screen edge over the dock)
        lift: Math.max(0, (ShellState.dockSpans[ShellState.panelScreen]?.reach ?? 0) - (insets[from] ?? 0))
        open: win.open
        padding: Theme.padding.normal
        panelWidth: 300
        panelHeight: Math.min(height, col.implicitHeight + Theme.padding.normal * 2)

        ColumnLayout {
            id: col
            anchors.left: parent.left
            anchors.right: parent.right
            spacing: 2

            RowLayout {
                Layout.fillWidth: true
                Layout.margins: Theme.padding.small
                spacing: Theme.spacing.normal
                IconImage { visible: !win.isTrash; implicitSize: 28; source: win.isTrash ? "" : Icons.path(win.entry?.icon ?? win.item?.appId ?? "", "application-x-executable") }
                MaterialIcon { visible: win.isTrash; icon: "delete"; Layout.preferredWidth: 28 }
                StyledText {
                    Layout.fillWidth: true; font.weight: Font.Bold; elide: Text.ElideRight
                    text: win.isTrash ? I18n.tr("Thùng rác") + (Trash.count > 0 ? " · " + Trash.count : "") : win.entry?.name ?? win.item?.appId ?? ""
                }
            }
            MenuRow {
                visible: win.isTrash
                icon: "folder_open"; label: I18n.tr("Mở thùng rác")
                onActivated: win.act(() => Trash.open())
            }
            MenuRow {
                visible: win.isTrash && Trash.count > 0
                icon: "delete_forever"; danger: true
                label: win.emptyArmed ? I18n.tr("Bấm lần nữa để xoá vĩnh viễn") : I18n.tr("Dọn sạch thùng rác")
                onActivated: { if (win.emptyArmed) win.act(() => Trash.empty()); else win.emptyArmed = true; }
            }
            Repeater {
                model: win.item?.windows ?? []
                MenuRow {
                    required property var modelData
                    icon: modelData.is_focused ? "radio_button_checked" : "web_asset"
                    label: modelData.title || modelData.app_id
                    onActivated: win.act(() => Niri.focusWindow(modelData.id))
                }
            }
            Rectangle { visible: (win.item?.windows.length ?? 0) > 0; Layout.fillWidth: true; Layout.topMargin: 4; Layout.bottomMargin: 4; implicitHeight: 1; color: Theme.colors.m3outlineVariant }
            MenuRow {
                // only through the desktop entry: an app_id is not a program to run (audit 9)
                visible: !!win.entry
                icon: "add"; label: I18n.tr("Cửa sổ mới")
                onActivated: win.act(() => Apps.exec(win.entry, null))
            }
            Repeater {
                // Desktop actions (e.g. "New private window")
                model: win.entry?.actions ?? []
                MenuRow {
                    required property var modelData
                    icon: "bolt"; label: modelData.name
                    onActivated: win.act(() => Apps.exec(win.entry, modelData))
                }
            }
            MenuRow {
                visible: !!win.inFolder
                icon: "drive_file_move"; label: I18n.tr("Bỏ khỏi thư mục %1").arg(win.inFolder)
                onActivated: win.act(() => win.applyFolders(D.removeFromFolder(win.pinnedList, win.folders, win.item.appId)))
            }
            Repeater {
                model: win.item && !win.isTrash ? win.folderNames.filter(n => n !== win.inFolder) : []
                MenuRow {
                    required property string modelData
                    icon: "folder"; label: I18n.tr("Đưa vào thư mục %1").arg(modelData)
                    onActivated: win.act(() => win.applyFolders(D.addToFolder(win.pinnedList, win.folders, win.item.appId, modelData)))
                }
            }
            MenuRow {
                visible: !win.isTrash && !win.inFolder
                icon: "create_new_folder"; label: I18n.tr("Thư mục mới trên dock")
                // 6.86.5: made with a free name, then its popup opens with the name selected to type over
                onActivated: {
                    const n = D.newFolderName(win.folders, I18n.tr("Thư mục")), app = win.item, x = ShellState.dockX, scr = ShellState.panelScreen;
                    win.applyFolders(D.addToFolder(win.pinnedList, win.folders, app.appId, n));
                    win.close();
                    Qt.callLater(() => ShellState.renameDockFolder({ appId: "folder:" + n, kind: "folder", name: n, pinned: true, windows: [], items: [app] }, x, scr));
                }
            }
            MenuRow {
                visible: !win.isTrash && !win.inFolder
                icon: win.pinned ? "keep_off" : "keep"; label: win.pinned ? I18n.tr("Bỏ ghim khỏi dock") : I18n.tr("Ghim vào dock")
                onActivated: win.act(() => Config.setForScreen("dock", win.pinScreen, "pinned", D.togglePin(win.pinnedList, win.item.appId)))
            }
            MenuRow {
                visible: (win.item?.windows.length ?? 0) > 0
                icon: "close"; label: (win.item?.windows.length ?? 0) > 1 ? I18n.tr("Đóng tất cả cửa sổ") : I18n.tr("Đóng cửa sổ")
                danger: true
                onActivated: win.act(() => { for (const w of win.item.windows) Niri.action("close-window", "--id", String(w.id)); })
            }
        }
    }
}
