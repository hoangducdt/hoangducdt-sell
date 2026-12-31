import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/sysinfo.js" as Sys
import "../../lib/processes.js" as Ps
import "../../lib/perfextra.js" as PE

StyledRect {
    id: root

    required property var modelData
    required property var table
    readonly property bool many: modelData.members.length > 1
    readonly property bool opened: many && table.opened === modelData.key
    readonly property bool asked: table.asking === modelData.key
    readonly property bool forced: table.forced(modelData)
    readonly property bool menu: !many && table.menu === modelData.key
    readonly property bool paused: modelData.state === "T"
    readonly property bool can: Ps.stoppable(modelData, table.shellPid)

    width: ListView.view ? ListView.view.width : (parent ? parent.width : 0)
    implicitHeight: 40 + (menu ? 40 : 0) + (opened ? members.implicitHeight + 8 : 0)
    radius: Theme.rounding.small
    color: Theme.tint(Theme.colors.m3surfaceContainerHigh)

    MouseArea {
        width: parent.width; height: 40
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        cursorShape: root.many ? Qt.PointingHandCursor : Qt.ArrowCursor
        onClicked: m => {
            if (root.many) root.table.opened = root.opened ? "" : root.modelData.key;
            else if (m.button === Qt.RightButton) root.table.menu = root.menu || !root.can ? "" : root.modelData.key;
        }
    }
    RowLayout {
        anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
        height: 40
        anchors.leftMargin: Theme.padding.normal
        anchors.rightMargin: Theme.padding.small
        spacing: Theme.spacing.normal
        StyledText {
            Layout.fillWidth: true
            Layout.leftMargin: Math.min(6, root.modelData.depth || 0) * 14
            elide: Text.ElideRight
            text: ((root.modelData.depth || 0) > 0 ? "└ " : "") + root.modelData.name + (root.modelData.twin ? "  " + root.modelData.pid : "") + (root.many ? "  · " + I18n.tr("%1 tiến trình").arg(root.modelData.members.length) : "") + (root.paused ? "  · " + I18n.tr("đã tạm dừng") : "")
            color: root.paused ? Theme.colors.m3tertiary : Theme.colors.m3onSurface
        }
        StyledText { visible: !root.table.view.group; Layout.preferredWidth: 64; horizontalAlignment: Text.AlignRight; text: root.modelData.pid; size: "small"; color: Theme.colors.m3outline; font.family: Theme.monoFamily }
        StyledText { Layout.preferredWidth: 56; horizontalAlignment: Text.AlignRight; text: Sys.cpuShare(root.modelData.cpu, root.table.cores).toFixed(1) + "%"; font.family: Theme.monoFamily }
        StyledText { Layout.preferredWidth: 80; horizontalAlignment: Text.AlignRight; text: Sys.formatBytes(root.modelData.mem); color: Theme.colors.m3onSurfaceVariant; font.family: Theme.monoFamily }
        StyledText { Layout.preferredWidth: 76; horizontalAlignment: Text.AlignRight; text: PE.formatRate(root.modelData.io); size: "small"; color: Theme.colors.m3onSurfaceVariant; font.family: Theme.monoFamily }
        StyledText { Layout.preferredWidth: 76; horizontalAlignment: Text.AlignRight; text: PE.formatRate(root.modelData.net); size: "small"; color: Theme.colors.m3onSurfaceVariant; font.family: Theme.monoFamily }
        StyledText { visible: root.table.hasGpu; Layout.preferredWidth: 56; horizontalAlignment: Text.AlignRight; text: root.table.percent(root.modelData.gpu); font.family: Theme.monoFamily }
        StyledText { visible: root.table.hasVram; Layout.preferredWidth: 80; horizontalAlignment: Text.AlignRight; text: root.table.bytes(root.modelData.vram); color: Theme.colors.m3onSurfaceVariant; font.family: Theme.monoFamily }
        Item {
            Layout.preferredWidth: Math.max(root.table.stopSpace, end.implicitWidth)
            Layout.preferredHeight: 34
            Chip {
                id: end
                anchors.right: parent.right
                opacity: root.can ? 1 : 0
                enabled: root.can
                icon: root.forced ? "dangerous" : "close"
                text: root.asked ? (root.forced ? I18n.tr("Bấm lần nữa để buộc dừng") : I18n.tr("Bấm lần nữa để dừng")) : (root.forced ? I18n.tr("Buộc dừng") : I18n.tr("Dừng"))
                selected: root.asked
                onClicked: root.table.stop(root.modelData)
            }
        }
    }
    ColumnLayout {
        id: members
        visible: root.opened
        anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
        anchors.topMargin: 40
        anchors.leftMargin: Theme.padding.large * 2
        anchors.rightMargin: Theme.padding.small
        spacing: 0
        Repeater {
            model: root.opened ? Ps.sorted(Ps.alone(root.modelData.members), root.table.view.sort) : []
            RowLayout {
                id: member
                required property var modelData
                Layout.fillWidth: true
                spacing: Theme.spacing.normal
                StyledText { Layout.fillWidth: true; elide: Text.ElideRight; text: member.modelData.name + "  " + member.modelData.pid; size: "small"; color: Theme.colors.m3onSurfaceVariant }
                StyledText { Layout.preferredWidth: 56; horizontalAlignment: Text.AlignRight; text: Sys.cpuShare(member.modelData.cpu, root.table.cores).toFixed(1) + "%"; size: "small"; font.family: Theme.monoFamily }
                StyledText { Layout.preferredWidth: 80; horizontalAlignment: Text.AlignRight; text: Sys.formatBytes(member.modelData.mem); size: "small"; font.family: Theme.monoFamily }
                StyledText { visible: root.table.hasGpu; Layout.preferredWidth: 56; horizontalAlignment: Text.AlignRight; text: root.table.percent(member.modelData.gpu); size: "small"; font.family: Theme.monoFamily }
                StyledText { visible: root.table.hasVram; Layout.preferredWidth: 80; horizontalAlignment: Text.AlignRight; text: root.table.bytes(member.modelData.vram); size: "small"; font.family: Theme.monoFamily }
                Item {
                    Layout.preferredWidth: Math.max(root.table.stopSpace, endOne.implicitWidth)
                    Layout.preferredHeight: 30
                    readonly property string key: member.modelData.key
                    Chip {
                        id: endOne
                        anchors.right: parent.right
                        readonly property bool can: Ps.stoppable(member.modelData, root.table.shellPid)
                        implicitHeight: 28
                        opacity: can ? 1 : 0
                        enabled: can
                        icon: hard ? "dangerous" : "close"
                        readonly property bool hard: root.table.forced(member.modelData)
                        text: root.table.asking === parent.key ? (hard ? I18n.tr("Bấm lần nữa để buộc dừng") : I18n.tr("Bấm lần nữa để dừng")) : (hard ? I18n.tr("Buộc dừng") : I18n.tr("Dừng"))
                        selected: root.table.asking === parent.key
                        onClicked: root.table.stop(member.modelData)
                    }
                }
            }
        }
    }
    Flow {
        visible: root.menu
        anchors.left: parent.left; anchors.right: parent.right; anchors.bottom: parent.bottom
        anchors.leftMargin: Theme.padding.normal; anchors.bottomMargin: 4
        height: 34
        spacing: 4
        Chip {
            icon: "info"
            text: I18n.tr("Chi tiết")
            onClicked: { root.table.inspect(root.modelData); root.table.menu = ""; }
        }
        Chip {
            icon: root.paused ? "play_arrow" : "pause"
            text: root.paused ? I18n.tr("Tiếp tục") : I18n.tr("Tạm dừng")
            onClicked: { root.table.run(Ps.signalArgv(root.modelData.pid, root.paused ? "CONT" : "STOP", root.table.all, root.table.shellPid)); root.table.menu = ""; }
        }
        StyledText { text: I18n.tr("Ưu tiên (nice):"); size: "small"; color: Theme.colors.m3onSurfaceVariant; height: 32; verticalAlignment: Text.AlignVCenter; leftPadding: 8 }
        Repeater {
            model: root.menu ? Ps.niceChoices(root.modelData.nice) : []
            Chip {
                required property int modelData
                text: String(modelData)
                selected: modelData === root.modelData.nice
                onClicked: { root.table.run(Ps.reniceArgv(root.modelData.pid, modelData, root.table.all, root.table.shellPid)); root.table.menu = ""; }
            }
        }
    }
}
