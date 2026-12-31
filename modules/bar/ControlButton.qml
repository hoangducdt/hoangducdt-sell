import QtQuick
import Quickshell
import qs.theme
import qs.services
import qs.components

IconButton {
    id: btn
    icon: Notifs.dnd ? "notifications_off" : "tune"
    tooltip: [I18n.tr("Bảng hệ thống"), Notifs.dnd ? I18n.tr("Không làm phiền") : Notifs.quietWhy].filter(t => t).join(" · ")
    fallback: ""
    type: ShellState.openPanel === "syspanel" && ["main", "notifs"].includes(ShellState.syspanelPage) ? "filled" : "tonal"
    padding: 3
    iconSize: Theme.barFor(QsWindow.window?.screen?.name ?? "").iconSize
    onClicked: ShellState.openSyspanel("main")
    HoverOpen { isOpen: ShellState.openPanel === "syspanel" && ShellState.syspanelPage === "main"; onOpen: ShellState.openSyspanel("main") }
    Rectangle {
        visible: Updates.count > 0
        width: 7; height: 7; radius: 3.5
        anchors { top: parent.top; right: parent.right; topMargin: 1; rightMargin: 1 }
        color: Theme.colors.m3tertiary
    }
}
