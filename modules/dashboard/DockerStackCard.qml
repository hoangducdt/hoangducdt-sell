import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../settings"

StyledRect {
    id: card

    required property var modelData
    readonly property var s: modelData
    readonly property bool up: s.running > 0
    readonly property bool mine: DockerStacks.busy === s.id
    readonly property bool busy: DockerStacks.busy !== ""
    readonly property bool editing: DockerStacks.editing === s.id
    readonly property bool failed: DockerStacks.error !== "" && DockerStacks.errorOf === s.id
    readonly property bool dirty: editing && DockerStacks.dirty
    readonly property bool blocked: DockerStacks.blocks(s)

    Layout.fillWidth: true
    implicitHeight: col.implicitHeight + Theme.padding.normal * 2
    radius: Theme.rounding.normal
    color: Theme.colors.m3surfaceContainerHigh

    ColumnLayout {
        id: col
        anchors { left: parent.left; right: parent.right; top: parent.top; margins: Theme.padding.normal }
        spacing: Theme.spacing.small
        RowLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.normal
            Rectangle { Layout.preferredWidth: 10; Layout.preferredHeight: 10; radius: 5; color: card.s.bad ? Theme.colors.m3error : card.up ? Theme.colors.m3primary : Theme.colors.m3outline }
            ColumnLayout {
                Layout.fillWidth: true
                spacing: 0
                StyledText { text: card.s.name; font.weight: Font.DemiBold; elide: Text.ElideRight; Layout.fillWidth: true }
                StyledText {
                    text: (!card.s.file ? I18n.tr("không thấy tệp compose") : card.s.total ? I18n.tr("%1 / %2 container đang chạy").arg(card.s.running).arg(card.s.total) : I18n.tr("chưa chạy")) + "  ·  " + (card.s.saved ? card.s.dir : card.s.files.join(", "))
                    size: "small"; color: card.s.file ? Theme.colors.m3onSurfaceVariant : Theme.colors.m3error; elide: Text.ElideMiddle; Layout.fillWidth: true
                }
            }
            IconButton { visible: !card.s.saved; icon: "playlist_add"; tooltip: I18n.tr("Bộ này không do bạn thêm: xem đường dẫn, đúng thì thêm vào danh sách để chạy và sửa"); onClicked: DockerStacks.add(card.s.dir) }
            IconButton { visible: card.s.saved && card.s.file !== "" && (!card.up || card.s.running < card.s.total); disabled: card.busy || card.dirty; icon: "play_arrow"; tooltip: I18n.tr("Chạy cả bộ"); onClicked: DockerStacks.run("up", card.s) }
            IconButton { visible: card.up; disabled: card.busy; icon: "stop"; tooltip: I18n.tr("Dừng cả bộ"); onClicked: DockerStacks.run("stop", card.s) }
            IconButton { visible: card.up; disabled: card.busy; icon: "restart_alt"; tooltip: I18n.tr("Khởi động lại cả bộ"); onClicked: DockerStacks.run("restart", card.s) }
            IconButton { visible: card.s.saved && card.s.file !== ""; disabled: card.busy || card.dirty; icon: "update"; tooltip: I18n.tr("Tải image mới rồi chạy lại"); onClicked: DockerStacks.run("update", card.s) }
            IconButton {
                visible: card.s.saved && card.s.file !== ""; disabled: card.dirty || card.blocked; icon: card.editing ? "expand_less" : "edit"
                tooltip: card.dirty || card.blocked ? I18n.tr("Còn thay đổi chưa lưu") : I18n.tr("Sửa tệp của bộ")
                onClicked: card.editing ? DockerStacks.closeEdit() : DockerStacks.edit(card.s, card.s.file)
            }
            IconButton { visible: card.s.saved && !card.s.total; icon: "close"; tooltip: I18n.tr("Bỏ khỏi danh sách (không xoá tệp)"); onClicked: DockerStacks.forget(card.s.dir) }
        }
        StyledText {
            visible: card.mine || card.failed
            Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; textFormat: Text.PlainText
            color: card.failed ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant
            text: card.failed ? DockerStacks.error : I18n.tr("Đang làm…") + "  " + (DockerStacks.lines[DockerStacks.lines.length - 1] ?? "")
        }
        Loader {
            Layout.fillWidth: true
            active: card.editing
            visible: active
            sourceComponent: ColumnLayout {
                spacing: Theme.spacing.small
                RowLayout {
                    Layout.fillWidth: true
                    spacing: Theme.spacing.small
                    Segmented {
                        value: DockerStacks.file
                        options: [{ value: card.s.file, label: card.s.file, disabled: card.dirty }, { value: ".env", label: ".env", disabled: card.dirty }]
                        onPicked: v => { if (v !== DockerStacks.file) DockerStacks.edit(card.s, v); }
                    }
                    Item { Layout.fillWidth: true }
                    ConfirmChip {
                        visible: card.s.total > 0; enabled: !card.busy
                        idleIcon: "delete"; label: I18n.tr("Gỡ bộ"); confirmLabel: I18n.tr("Bấm lần nữa để gỡ container (volume giữ lại)")
                        onConfirmed: DockerStacks.run("down", card.s)
                    }
                    Chip { visible: card.dirty; icon: "undo"; text: I18n.tr("Bỏ thay đổi"); onClicked: area.text = DockerStacks.loaded }
                    Chip { visible: DockerStacks.savedNow && !card.dirty; enabled: !card.busy; selected: true; icon: "play_arrow"; text: I18n.tr("Áp dụng"); onClicked: DockerStacks.run("up", card.s) }
                    Chip { enabled: !card.busy && !card.dirty; opacity: enabled ? 1 : 0.4; icon: "construction"; text: I18n.tr("Build lại"); onClicked: DockerStacks.run("build", card.s) }
                    Chip {
                        enabled: DockerStacks.md5 !== "" && !DockerStacks.writing && card.dirty
                        opacity: enabled ? 1 : 0.4; selected: enabled
                        icon: "save"; text: I18n.tr("Lưu"); onClicked: DockerStacks.save(card.s)
                    }
                }
                StyledText {
                    visible: text !== ""
                    Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; textFormat: Text.PlainText
                    color: DockerStacks.editError ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant
                    text: DockerStacks.editError || (DockerStacks.savedNow ? I18n.tr("Đã lưu, bản cũ được giữ. Bấm Áp dụng để bộ chạy theo tệp mới.") : DockerStacks.md5 === "none" ? I18n.tr("Tệp chưa có, lưu để tạo") : "")
                }
                StyledRect {
                    Layout.fillWidth: true
                    Layout.preferredHeight: 360
                    radius: Theme.rounding.normal
                    color: Theme.colors.m3surfaceContainerLowest
                    ScrollView {
                        anchors.fill: parent
                        anchors.margins: Theme.padding.normal
                        TextArea {
                            id: area
                            enabled: DockerStacks.md5 !== ""
                            textFormat: TextEdit.PlainText
                            font.family: Theme.monoFamily
                            font.pixelSize: 13
                            color: Theme.colors.m3onSurface
                            selectionColor: Theme.colors.m3primary
                            wrapMode: TextEdit.NoWrap
                            background: null
                            Component.onCompleted: text = DockerStacks.draft
                            onTextChanged: if (DockerStacks.md5 !== "") DockerStacks.draft = text
                            Connections {
                                target: DockerStacks
                                function onOpened(): void { area.text = DockerStacks.loaded; }
                            }
                            Keys.onTabPressed: insert(cursorPosition, "  ")
                        }
                    }
                }
            }
        }
    }
}
