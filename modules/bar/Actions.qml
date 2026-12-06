import QtQuick
import Quickshell
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import qs.config
import "../../lib/features.js" as Features

// Left-side shortcut buttons: launcher, quick tools, AI, wallpapers, colour picker.
// Resting on a button opens its panel (except search and the colour picker).
GridLayout {
    id: root
    // the screen of the bar this sits in
    readonly property string barScreen: QsWindow.window?.screen?.name ?? ""
    readonly property real iconPx: Theme.barFor(barScreen).iconSize
    flow: Theme.barVerticalFor(root.barScreen) ? GridLayout.TopToBottom : GridLayout.LeftToRight
    rows: Theme.barVerticalFor(root.barScreen) ? -1 : 1
    columns: Theme.barVerticalFor(root.barScreen) ? 1 : -1
    rowSpacing: 0
    columnSpacing: 0
    IconButton { icon: "search"; tooltip: I18n.tr("Trình khởi chạy"); padding: 3; iconSize: root.iconPx; onClicked: ShellState.openLauncher("") }
    IconButton { icon: "construction"; visible: Features.on(Config.get("features", {}), "quickactions"); padding: 3; iconSize: root.iconPx; onClicked: ShellState.toggle("quickactions", "")
        HoverOpen { isOpen: ShellState.openPanel === "quickactions"; onOpen: ShellState.toggle("quickactions", "") } }
    IconButton { icon: "smart_toy"; visible: Features.on(Config.get("features", {}), "ai"); padding: 3; iconSize: root.iconPx; onClicked: ShellState.toggle("ai", "")
        HoverOpen { isOpen: ShellState.openPanel === "ai"; onOpen: ShellState.toggle("ai", "") } }
    IconButton { icon: "wallpaper"; padding: 3; iconSize: root.iconPx; onClicked: ShellState.toggle("wallpaper", "")
        HoverOpen { isOpen: ShellState.openPanel === "wallpaper"; onOpen: ShellState.toggle("wallpaper", "") } }
    IconButton { icon: "colorize"; padding: 3; iconSize: root.iconPx; onClicked: Screenshot.pickColor() }   // pick a colour → clipboard
}
