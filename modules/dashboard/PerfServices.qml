import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../../lib/sysinfo.js" as Sys
import "../../lib/perfextra.js" as PE
import "../../lib/proc.js" as Proc

ColumnLayout {
    id: root

    property bool want: false
    property string scope: "system"
    property string readingScope: ""
    property string query: ""
    property var list: []
    property bool more: false
    property string errorMsg: ""
    property string detailUnit: ""
    property string detailScope: ""
    property var detailData: null
    readonly property var shownList: {
        const f = PE.filterServices(list, query);
        return more ? f : f.slice(0, 20);
    }

    spacing: Theme.spacing.small

    function reload(): void {
        if (svcRead.running) return;
        readingScope = root.scope;
        svcRead.command = Proc.run(PE.servicesArgv(readingScope));
        svcRead.running = true;
    }
    function act(unit: string, action: string, rowScope: string): void {
        const argv = PE.serviceActionArgv(unit, action, rowScope || root.scope);
        if (!argv || svcAct.running) return;
        errorMsg = "";
        svcAct.command = Proc.run(argv);
        svcAct.running = true;
    }
    function openDetail(unit: string, rowScope: string): void {
        if (detailUnit === unit && detailScope === rowScope) {
            detailUnit = "";
            detailScope = "";
            detailData = null;
            return;
        }
        const argv = PE.serviceDetailArgv(unit, rowScope || root.scope);
        if (!argv) return;
        detailUnit = unit;
        detailScope = rowScope || root.scope;
        detailData = null;
        svcDetail.command = Proc.run(argv);
        svcDetail.running = true;
    }

    onWantChanged: if (want) reload()
    onScopeChanged: {
        detailUnit = "";
        detailData = null;
        if (want) reload();
    }

    Process {
        id: svcRead
        stdout: StdioCollector {
            onStreamFinished: {
                if (root.readingScope !== root.scope) {
                    root.reload();
                    return;
                }
                root.list = PE.parseServices(text, root.readingScope);
            }
        }
    }
    Process {
        id: svcAct
        stderr: StdioCollector { id: svcErr }
        onExited: (code, status) => {
            root.errorMsg = PE.serviceError(code, svcErr.text);
            root.reload();
        }
    }
    Process {
        id: svcDetail
        stdout: StdioCollector {
            onStreamFinished: root.detailData = PE.parseServiceDetail(text)
        }
    }

    RowLayout {
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        StyledText { text: I18n.tr("Dịch vụ Systemd"); font.weight: Font.DemiBold; Layout.fillWidth: true }
        Chip { text: I18n.tr("Hệ thống"); selected: root.scope === "system"; onClicked: root.scope = "system" }
        Chip { text: I18n.tr("Người dùng"); selected: root.scope === "user"; onClicked: root.scope = "user" }
        Chip { icon: "refresh"; text: I18n.tr("Làm mới"); onClicked: root.reload() }
    }

    StyledRect {
        visible: root.errorMsg !== ""
        Layout.fillWidth: true
        implicitHeight: errRow.implicitHeight + 12
        radius: Theme.rounding.small
        color: Theme.colors.m3errorContainer
        RowLayout {
            id: errRow
            anchors.left: parent.left; anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter
            anchors.leftMargin: Theme.padding.normal; anchors.rightMargin: Theme.padding.small
            StyledText { Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onErrorContainer; text: I18n.tr(root.errorMsg) }
            IconButton { icon: "close"; padding: 4; onClicked: root.errorMsg = "" }
        }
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

    StyledRect {
        visible: root.detailUnit !== ""
        Layout.fillWidth: true
        implicitHeight: svcDetCol.implicitHeight + Theme.padding.normal * 2
        radius: Theme.rounding.small
        color: Theme.tint(Theme.colors.m3surfaceContainerHighest)
        ColumnLayout {
            id: svcDetCol
            anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
            anchors.margins: Theme.padding.normal
            spacing: 4
            RowLayout {
                Layout.fillWidth: true
                StyledText { Layout.fillWidth: true; font.weight: Font.DemiBold; text: root.detailUnit }
                IconButton { icon: "close"; padding: 4; onClicked: { root.detailUnit = ""; root.detailData = null; } }
            }
            StyledText {
                visible: root.detailData !== null
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
                text: root.detailData
                    ? ((root.detailData.mainPid ? "PID " + root.detailData.mainPid : "")
                       + (root.detailData.memory !== null ? " · RAM " + Sys.formatBytes(root.detailData.memory) : "")
                       + (root.detailData.fragmentPath ? " · " + root.detailData.fragmentPath : ""))
                    : ""
            }
            StyledText {
                visible: root.detailData !== null
                Layout.fillWidth: true; wrapMode: Text.WrapAnywhere; size: "small"; font.family: Theme.monoFamily
                text: root.detailData ? (root.detailData.logs || I18n.tr("Chưa có nhật ký")) : ""
            }
        }
    }

    StyledText {
        visible: !svcRead.running && root.shownList.length === 0
        text: root.list.length ? I18n.tr("Không có dịch vụ nào khớp") : I18n.tr("Không đọc được danh sách dịch vụ")
        color: Theme.colors.m3onSurfaceVariant
    }
    ListView {
        Layout.fillWidth: true
        Layout.preferredHeight: root.more ? Math.min(contentHeight, 480) : contentHeight
        clip: true
        spacing: Theme.spacing.small
        interactive: root.more
        boundsBehavior: Flickable.StopAtBounds
        model: ScriptModel { objectProp: "unit"; values: root.shownList }
        delegate: StyledRect {
            id: svcRow
            required property var modelData
            readonly property bool running: modelData.active === "active"
            readonly property bool enabled: modelData.fileState === "enabled"
            width: ListView.view.width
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
                    readonly property var stKeys: PE.serviceStateKeys(svcRow.modelData.active, svcRow.modelData.sub)
                    StyledText {
                        Layout.fillWidth: true
                        elide: Text.ElideRight
                        text: svcRow.modelData.unit + " · " + I18n.tr(parent.stKeys.activeKey) + " (" + I18n.tr(parent.stKeys.subKey) + ")"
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
                    icon: "article"
                    text: I18n.tr("Nhật ký")
                    selected: root.detailUnit === svcRow.modelData.unit && root.detailScope === svcRow.modelData.scope
                    onClicked: root.openDetail(svcRow.modelData.unit, svcRow.modelData.scope)
                }
                Chip {
                    visible: !svcRow.running
                    icon: "play_arrow"
                    text: I18n.tr("Chạy")
                    onClicked: root.act(svcRow.modelData.unit, "start", svcRow.modelData.scope)
                }
                ConfirmChip {
                    visible: svcRow.running
                    idleIcon: "stop"
                    label: I18n.tr("Dừng")
                    confirmLabel: I18n.tr("Bấm lần nữa để dừng")
                    onConfirmed: root.act(svcRow.modelData.unit, "stop", svcRow.modelData.scope)
                }
                ConfirmChip {
                    idleIcon: "restart_alt"
                    label: I18n.tr("Khởi động lại")
                    confirmLabel: I18n.tr("Bấm lần nữa để khởi động lại")
                    onConfirmed: root.act(svcRow.modelData.unit, "restart", svcRow.modelData.scope)
                }
                Chip {
                    icon: svcRow.enabled ? "toggle_on" : "toggle_off"
                    text: svcRow.enabled ? I18n.tr("Tắt tự chạy") : I18n.tr("Tự chạy")
                    selected: svcRow.enabled
                    onClicked: root.act(svcRow.modelData.unit, svcRow.enabled ? "disable" : "enable", svcRow.modelData.scope)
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
