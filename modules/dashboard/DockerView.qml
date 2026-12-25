import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components
import "../settings"

ColumnLayout {
    id: root

    property bool active: true
    onActiveChanged: active ? Docker.acquire() : Docker.release()
    Component.onCompleted: if (active) Docker.acquire()
    Component.onDestruction: if (active) Docker.release()
    spacing: Theme.spacing.normal
    readonly property var d: Docker.data

    StyledRect {
        visible: root.d.state === "noaccess"
        Layout.fillWidth: true
        implicitHeight: noAcc.implicitHeight + Theme.padding.large * 2
        radius: Theme.rounding.normal
        color: Theme.colors.m3errorContainer
        ColumnLayout {
            id: noAcc
            anchors { left: parent.left; right: parent.right; top: parent.top; margins: Theme.padding.large }
            StyledText { text: I18n.tr("Không kết nối được Docker"); font.weight: Font.DemiBold; color: Theme.colors.m3onErrorContainer }
            StyledText {
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onErrorContainer
                text: I18n.tr("Docker chưa chạy, hoặc tài khoản này chưa được phép dùng Docker (cần được thêm vào nhóm docker rồi đăng nhập lại).") + "\n" + root.d.reason
            }
        }
    }

    RowLayout {
        visible: root.d.state === "ok"
        Layout.fillWidth: true
        spacing: Theme.spacing.large
        Repeater {
            model: Docker.store.df
            Column {
                required property var modelData
                StyledText { text: I18n.tr(({ "Images": "Image", "Containers": "Container", "Local Volumes": "Volume", "Build Cache": "Cache build" })[modelData.type] ?? modelData.type); size: "small"; color: Theme.colors.m3onSurfaceVariant }
                StyledText { text: modelData.size + "  ·  " + modelData.total; font.weight: Font.DemiBold }
                StyledText { visible: modelData.reclaimable !== "0B"; text: I18n.tr("thu hồi được %1").arg(modelData.reclaimable); size: "small"; color: Theme.colors.m3onSurfaceVariant }
            }
        }
        Item { Layout.fillWidth: true }
        StyledText { text: I18n.tr("Docker %1").arg(root.d.version); size: "small"; color: Theme.colors.m3onSurfaceVariant }
        ConfirmChip {
            visible: Docker.unusedImages > 0; enabled: Docker.busy === ""
            idleIcon: "delete_sweep"
            label: I18n.tr("Dọn %1 image thừa").arg(Docker.unusedImages)
            confirmLabel: I18n.tr("Bấm lần nữa để xoá %1 image thừa").arg(Docker.unusedImages)
            onConfirmed: Docker.prune("images")
        }
        ConfirmChip {
            visible: Docker.store.df.some(x => x.type === "Build Cache" && x.total > 0); enabled: Docker.busy === ""
            idleIcon: "delete_sweep"; label: I18n.tr("Dọn cache build"); confirmLabel: I18n.tr("Bấm lần nữa để dọn cache build")
            onConfirmed: Docker.prune("cache")
        }
    }
    StyledText { visible: Docker.error !== ""; Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3error; text: Docker.error }

    Binding { target: Docker; property: "volumesShown"; value: root.active && tabs.current === 3 }
    SettingTabs {
        id: tabs
        onCurrentChanged: if (current !== 0) Docker.hideLogs()
        visible: root.d.state === "ok"
        tabs: [{ label: "Container", icon: "deployed_code" }, { label: I18n.tr("Bộ compose"), icon: "stacks" }, { label: "Image", icon: "layers" }, { label: "Volume", icon: "database" }, { label: I18n.tr("Mạng"), icon: "lan" }]
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            StyledText { visible: !root.d.containers.length; text: I18n.tr("Chưa có container nào"); color: Theme.colors.m3onSurfaceVariant }
            Repeater {
                model: ScriptModel { values: Docker.ids }
                DockerContainer {}
            }
        }
        DockerStackList { active: root.active && visible }
        DockerImages {}
        DockerStorage {}
        DockerStorage { networks: true }
    }
}
