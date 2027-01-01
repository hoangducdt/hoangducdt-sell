import QtQuick
import qs.theme
import qs.services
import qs.components

Row {
    id: root

    required property var pane
    readonly property var can: pane.can
    spacing: Theme.spacing.small

    function restore(): void { if (pane.chosen.length) root.can.restore(pane.chosen); }
    function askPurge(): void { if (purge.enabled) purge.clicked(); }

    Chip {
        anchors.verticalCenter: parent.verticalCenter
        icon: "restore_from_trash"
        text: I18n.tr("Khôi phục")
        enabled: root.pane.chosen.length > 0 && !root.can.busy
        opacity: enabled ? 1 : 0.4
        onClicked: root.restore()
    }
    ConfirmChip {
        id: purge
        anchors.verticalCenter: parent.verticalCenter
        subject: root.pane.pickState
        enabled: root.pane.chosen.length > 0 && !root.can.busy
        idleIcon: "delete_forever"
        label: I18n.tr("Xoá hẳn")
        confirmLabel: I18n.tr("Bấm lần nữa để xoá hẳn")
        onConfirmed: root.can.purge(root.pane.chosen)
    }
    Rectangle { anchors.verticalCenter: parent.verticalCenter; width: 1; height: 20; color: Theme.colors.m3outlineVariant }
    ConfirmChip {
        anchors.verticalCenter: parent.verticalCenter
        subject: root.can.count
        enabled: root.can.count > 0 && !root.can.busy
        idleIcon: "delete_sweep"
        label: I18n.tr("Đổ thùng rác")
        confirmLabel: I18n.tr("Bấm lần nữa để xoá hẳn")
        onConfirmed: root.can.empty()
    }
}
