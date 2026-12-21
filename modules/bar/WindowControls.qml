import QtQuick
import Quickshell
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.config
import qs.components
import "../../lib/winctl.js" as WC

GridLayout {
    id: root
    readonly property string barScreen: QsWindow.window?.screen?.name ?? ""
    readonly property real iconPx: Theme.barFor(barScreen).iconSize
    readonly property bool vertical: Theme.barVerticalFor(barScreen)
    readonly property var win: Niri.focusedWindow
    readonly property var tips: ({ maximize: I18n.tr("Phóng to cột"), float: I18n.tr("Nổi / xếp lại"), fullscreen: I18n.tr("Toàn màn hình"), close: I18n.tr("Đóng cửa sổ") })
    readonly property bool shown: !!win && buttons.count > 0
    visible: shown
    flow: vertical ? GridLayout.TopToBottom : GridLayout.LeftToRight
    columns: vertical ? 1 : Math.max(1, children.length)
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
