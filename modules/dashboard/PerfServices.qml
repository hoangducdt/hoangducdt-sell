import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../../lib/perfextra.js" as PE
import "../../lib/proc.js" as Proc

ColumnLayout {
    id: root

    property bool want: false
    property string scope: "system"
    property string query: ""
    property var list: []
    property bool more: false
    readonly property var shownList: {
        const f = PE.filterServices(list, query);
        return more ? f.slice(0, 120) : f.slice(0, 20);
    }

    spacing: Theme.spacing.small

    function reload(): void {
        if (!svcRead.running) svcRead.running = true;
    }
    function act(unit: string, action: string): void {
        const argv = PE.serviceActionArgv(unit, action, root.scope);
        if (!argv || svcAct.running) return;
        svcAct.command = Proc.run(argv);
        svcAct.running = true;
    }

    onWantChanged: if (want) reload()
    onScopeChanged: if (want) reload()

    Process {
        id: svcRead
        command: Proc.run(PE.servicesArgv(root.scope))
        stdout: StdioCollector {
            onStreamFinished: root.list = PE.parseServices(text)
        }
    }
    Process { id: svcAct; onExited: root.reload() }

    RowLayout {
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        StyledText { text: I18n.tr("Dịch vụ Systemd"); font.weight: Font.DemiBold; Layout.fillWidth: true }
        Chip { text: I18n.tr("Hệ thống"); selected: root.scope === "system"; onClicked: root.scope = "system" }
        Chip { text: I18n.tr("Người dùng"); selected: root.scope === "user"; onClicked: root.scope = "user" }
        Chip { icon: "refresh"; text: I18n.tr("Làm mới"); onClicked: root.reload() }
    }

    StyledRect {
        Layout.fillWidth: true
        implicitHeight: 36
        radius: Theme.rounding.small
        color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
        RowLayout {
            anchors.fill: parent
            anchors.leftMargin: Theme.padding.normal
            anchors.rightMargin: Theme.padding.small
            spacing: Theme.spacing.small
            MaterialIcon { icon: "search"; font.pixelSize: 18; color: Theme.colors.m3onSurfaceVariant }
            TextInput {
                id: svcSearch
                Layout.fillWidth: true
                color: Theme.colors.m3onSurface
                font.family: Theme.fontFamily
                font.pixelSize: Theme.fontSize.normal
                selectByMouse: true
                text: root.query
                onTextChanged: root.query = text
                StyledText {
                    visible: svcSearch.text === ""
                    text: I18n.tr("Tìm dịch vụ theo tên hoặc trạng thái…")
                    color: Theme.colors.m3outline
                }
            }
            IconButton { visible: root.query !== ""; icon: "close"; padding: 4; onClicked: root.query = "" }
        }
    }

    Repeater {
        model: root.shownList
        StyledRect {
            id: svcRow
            required property var modelData
            readonly property bool running: modelData.active === "active"
            readonly property bool enabled: modelData.fileState === "enabled"
            Layout.fillWidth: true
            implicitHeight: 42
            radius: Theme.rounding.small
            color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
            RowLayout {
                anchors.fill: parent
                anchors.leftMargin: Theme.padding.normal
                anchors.rightMargin: Theme.padding.small
                spacing: Theme.spacing.small
                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 0
                    StyledText {
                        Layout.fillWidth: true
                        elide: Text.ElideRight
                        text: svcRow.modelData.unit + " · " + svcRow.modelData.active + " (" + svcRow.modelData.sub + ")"
                        color: svcRow.modelData.active === "failed" ? Theme.colors.m3error : svcRow.running ? Theme.colors.m3primary : Theme.colors.m3onSurface
                    }
                    StyledText {
                        visible: svcRow.modelData.desc !== ""
                        Layout.fillWidth: true
                        elide: Text.ElideRight
                        size: "small"
                        color: Theme.colors.m3onSurfaceVariant
                        text: svcRow.modelData.desc
                    }
                }
                Chip {
                    icon: svcRow.running ? "stop" : "play_arrow"
                    text: svcRow.running ? I18n.tr("Dừng") : I18n.tr("Chạy")
                    onClicked: root.act(svcRow.modelData.unit, svcRow.running ? "stop" : "start")
                }
                Chip {
                    icon: "restart_alt"
                    text: I18n.tr("Khởi động lại")
                    onClicked: root.act(svcRow.modelData.unit, "restart")
                }
                Chip {
                    icon: svcRow.enabled ? "toggle_on" : "toggle_off"
                    text: svcRow.enabled ? I18n.tr("Tắt tự chạy") : I18n.tr("Tự chạy")
                    selected: svcRow.enabled
                    onClicked: root.act(svcRow.modelData.unit, svcRow.enabled ? "disable" : "enable")
                }
            }
        }
    }

    Chip {
        visible: PE.filterServices(root.list, root.query).length > 20
        Layout.alignment: Qt.AlignHCenter
        icon: root.more ? "expand_less" : "expand_more"
        text: root.more ? I18n.tr("Thu gọn") : I18n.tr("Xem thêm")
        onClicked: root.more = !root.more
    }
}
