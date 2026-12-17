import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../settings"

// 6.153: dashboard → Docker (services/Docker.qml): containers (running first) with start / stop / restart and
// their last 200 lines of log; images, disk use, prune the dangling images (a second press confirms). No
// access to the daemon → why, and what to do. Read while the tab is shown.
ColumnLayout {
    id: root

    property bool active: true
    onActiveChanged: active ? Docker.acquire() : Docker.release()
    Component.onCompleted: if (active) Docker.acquire()
    Component.onDestruction: if (active) Docker.release()
    spacing: Theme.spacing.normal
    readonly property var d: Docker.data
    property bool pruneArmed: false
    Timer { id: disarm; interval: 4000; onTriggered: root.pruneArmed = false }

    // no access: why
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
                text: I18n.tr("Dịch vụ docker chưa chạy (sudo systemctl enable --now docker) hoặc bạn chưa thuộc nhóm docker (sudo usermod -aG docker $USER, rồi đăng nhập lại).") + "\n" + root.d.reason
            }
        }
    }

    // disk use + prune
    RowLayout {
        visible: root.d.state === "ok"
        Layout.fillWidth: true
        spacing: Theme.spacing.large
        Repeater {
            model: root.d.df
            Column {
                required property var modelData
                StyledText { text: I18n.tr(({ "Images": "Image", "Containers": "Container", "Local Volumes": "Volume", "Build Cache": "Cache build" })[modelData.type] ?? modelData.type); size: "small"; color: Theme.colors.m3onSurfaceVariant }
                StyledText { text: modelData.size + "  ·  " + modelData.total; font.weight: Font.DemiBold }
                StyledText { visible: modelData.reclaimable !== "0B"; text: I18n.tr("thu hồi được %1").arg(modelData.reclaimable); size: "small"; color: Theme.colors.m3onSurfaceVariant }
            }
        }
        Item { Layout.fillWidth: true }
        StyledText { text: I18n.tr("Docker %1").arg(root.d.version); size: "small"; color: Theme.colors.m3onSurfaceVariant }
        Chip {
            readonly property int n: Docker.data.images.filter(i => i.dangling).length
            visible: n > 0
            icon: root.pruneArmed ? "warning" : "delete_sweep"
            text: root.pruneArmed ? I18n.tr("Bấm lần nữa để xoá %1 image thừa").arg(n) : I18n.tr("Dọn %1 image thừa").arg(n)
            onClicked: { if (root.pruneArmed) { root.pruneArmed = false; Docker.prune(); } else { root.pruneArmed = true; disarm.restart(); } }
        }
    }
    StyledText { visible: Docker.error !== ""; Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3error; text: Docker.error }

    // containers
    SectionTitle { visible: root.d.state === "ok"; text: I18n.tr("Container") }
    StyledText { visible: root.d.state === "ok" && !root.d.containers.length; text: I18n.tr("Chưa có container nào"); color: Theme.colors.m3onSurfaceVariant }
    Repeater {
        model: root.d.state === "ok" ? root.d.containers : []
        StyledRect {
            id: row
            required property var modelData
            readonly property bool up: modelData.state === "running"
            readonly property bool busy: Docker.busy === modelData.id
            Layout.fillWidth: true
            implicitHeight: rowL.implicitHeight + Theme.padding.normal * 2
            radius: Theme.rounding.normal
            color: Theme.colors.m3surfaceContainerHigh
            RowLayout {
                id: rowL
                anchors { left: parent.left; right: parent.right; verticalCenter: parent.verticalCenter; margins: Theme.padding.normal }
                spacing: Theme.spacing.normal
                Rectangle { Layout.preferredWidth: 10; Layout.preferredHeight: 10; radius: 5; color: row.up ? Theme.colors.m3primary : Theme.colors.m3outline }
                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 0
                    StyledText { text: row.modelData.name + "  ·  " + row.modelData.image; font.weight: Font.DemiBold; elide: Text.ElideRight; Layout.fillWidth: true }
                    StyledText {
                        text: row.modelData.status + (row.modelData.ports ? "  ·  " + row.modelData.ports : "") + "  ·  " + row.modelData.short
                        size: "small"; color: Theme.colors.m3onSurfaceVariant; elide: Text.ElideRight; Layout.fillWidth: true
                    }
                }
                IconButton { visible: !row.up; disabled: row.busy; icon: "play_arrow"; tooltip: I18n.tr("Chạy"); onClicked: Docker.act("start", row.modelData.id) }
                IconButton { visible: row.up; disabled: row.busy; icon: "stop"; tooltip: I18n.tr("Dừng"); onClicked: Docker.act("stop", row.modelData.id) }
                IconButton { visible: row.up; disabled: row.busy; icon: "restart_alt"; tooltip: I18n.tr("Khởi động lại"); onClicked: Docker.act("restart", row.modelData.id) }
                IconButton {
                    icon: "receipt_long"; tooltip: I18n.tr("Nhật ký")
                    onClicked: Docker.logsOf === row.modelData.id ? Docker.hideLogs() : Docker.showLogs(row.modelData.id)
                }
            }
        }
    }
    // the log of the container picked
    StyledRect {
        visible: Docker.logsOf !== "" && root.d.state === "ok"
        Layout.fillWidth: true
        Layout.preferredHeight: 260
        radius: Theme.rounding.normal
        color: Theme.colors.m3surfaceContainerLowest
        ScrollView {
            anchors.fill: parent
            anchors.margins: Theme.padding.normal
            TextArea {
                readOnly: true
                text: Docker.logText || I18n.tr("(trống)")
                font.family: Theme.monoFamily ?? Theme.fontFamily
                font.pixelSize: 12
                color: Theme.colors.m3onSurface
                wrapMode: TextEdit.Wrap
                background: null
                onTextChanged: cursorPosition = length   // (the newest lines in view)
            }
        }
    }

    // images
    SectionTitle { visible: root.d.state === "ok" && root.d.images.length > 0; text: I18n.tr("Image") }
    Flow {
        visible: root.d.state === "ok"
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        Repeater {
            model: root.d.state === "ok" ? root.d.images : []
            Chip {
                required property var modelData
                icon: modelData.dangling ? "help" : "layers"
                text: (modelData.dangling ? modelData.short : modelData.repo + ":" + modelData.tag) + "  ·  " + modelData.size
            }
        }
    }
}
