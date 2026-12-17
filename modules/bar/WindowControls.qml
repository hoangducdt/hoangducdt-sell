import QtQuick
import Quickshell
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.config
import qs.components
import "../../lib/winctl.js" as WC

// 6.95: buttons for the focused window (bar module "winctl"): float / tile, fullscreen, maximize the
// column, close — which ones: bar.winctl (Settings → Bar). Hidden while no window has the focus.
GridLayout {
    id: root
    readonly property string barScreen: QsWindow.window?.screen?.name ?? ""
    readonly property real iconPx: Theme.barFor(barScreen).iconSize
    readonly property bool vertical: Theme.barVerticalFor(barScreen)
    readonly property var win: Niri.focusedWindow
    readonly property var tips: ({ maximize: I18n.tr("Phóng to cột"), float: I18n.tr("Nổi / xếp lại"), fullscreen: I18n.tr("Toàn màn hình"), close: I18n.tr("Đóng cửa sổ") })
    readonly property bool shown: !!win && buttons.count > 0   // BarContent drops the slot (no gap)
    visible: shown
    flow: vertical ? GridLayout.TopToBottom : GridLayout.LeftToRight
    rows: vertical ? -1 : 1
    columns: vertical ? 1 : -1
    rowSpacing: 0
    columnSpacing: 0

    Repeater {
        id: buttons
        model: WC.buttons(Config.get("bar.winctl", ({})))
        IconButton {
            required property string modelData
            icon: WC.icon(modelData, root.win, Niri.fullscreen)
            toggled: WC.on(modelData, root.win, Niri.fullscreen)
            tooltip: root.tips[modelData] ?? ""
            padding: 3
            iconSize: root.iconPx
            onClicked: { const a = WC.argv(modelData, root.win?.id); if (a.length) Niri.action(...a); }
        }
    }
}
