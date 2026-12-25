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
    onActiveChanged: active ? DockerStacks.acquire() : DockerStacks.release()
    Component.onCompleted: if (active) DockerStacks.acquire()
    Component.onDestruction: if (active) DockerStacks.release()
    spacing: Theme.spacing.small

    SettingRow {
        icon: "create_new_folder"; title: I18n.tr("Thêm bộ")
        description: I18n.tr("Chọn thư mục có tệp compose. Bộ đang chạy tự hiện ở đây.")
        PathBox { id: box; folder: true; boxWidth: 300; title: I18n.tr("Thư mục của bộ"); onCommitted: p => { if (!p) return; DockerStacks.add(p); box.text = ""; } }
    }
    StyledText {
        visible: DockerStacks.error !== "" && !DockerStacks.list.some(s => s.id === DockerStacks.errorOf)
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3error; text: DockerStacks.error
    }
    Repeater {
        model: ScriptModel { objectProp: "id"; values: DockerStacks.list }
        DockerStackCard {}
    }
    StyledText { visible: !DockerStacks.list.length; text: I18n.tr("Chưa có bộ nào"); color: Theme.colors.m3onSurfaceVariant }
}
