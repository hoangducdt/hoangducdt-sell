import QtQuick
import Quickshell
import qs.theme
import qs.services
import qs.components

// Opens the control centre (system panel: brightness, quick toggles, notifications).
// A dot when package updates are waiting (services/Updates); a muted bell while notifications are held back.
IconButton {
    id: btn
    // a muted bell while notifications are held back (Không làm phiền by hand, quiet hours, recording…)
    icon: Notifs.silenced ? "notifications_off" : "tune"
    tooltip: Notifs.silenced ? I18n.tr("Bảng hệ thống") + " · " + I18n.tr("Không làm phiền") : I18n.tr("Bảng hệ thống")
    fallback: ""
    type: ShellState.openPanel === "syspanel" && ["main", "notifs"].includes(ShellState.syspanelPage) ? "filled" : "tonal"
    padding: 3
    iconSize: Theme.barFor(QsWindow.window?.screen?.name ?? "").iconSize   // this bar's screen
    onClicked: ShellState.openSyspanel("main")
    HoverOpen { isOpen: ShellState.openPanel === "syspanel" && ShellState.syspanelPage === "main"; onOpen: ShellState.openSyspanel("main") }
    Rectangle {
        visible: Updates.count > 0
        width: 7; height: 7; radius: 3.5
        anchors { top: parent.top; right: parent.right; topMargin: 1; rightMargin: 1 }
        color: Theme.colors.m3tertiary
    }
}
