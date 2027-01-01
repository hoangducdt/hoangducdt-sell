import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../../lib/fileops.js" as O
import "../../../lib/localsend.js" as LS
import "../../../lib/downloads.js" as D

StyledRect {
    id: root

    required property var jobs
    property bool wanted: true
    readonly property var t: jobs.progress
    readonly property string op: jobs.current ? jobs.current.job.op : ""
    readonly property bool moving: !!t && !t.flushing && !jobs.paused
    readonly property string timeLeft: moving && t.left >= 1 ? D.clock(Math.round(t.left)) : ""
    readonly property string speed: moving && t.rate > 0 ? LS.sizeText(t.rate) + "/s" : ""
    readonly property string brief: [speed, timeLeft ? I18n.tr("còn %1").arg(timeLeft) : ""].filter(x => x).join("  ·  ")
    readonly property string title: {
        if (!t) return "";
        if (jobs.paused) return I18n.tr("Đang tạm dừng");
        if (t.flushing) return I18n.tr("Đang ghi nốt ra ổ…");
        return ({ copy: I18n.tr("Đang chép"), move: I18n.tr("Đang chuyển"), pack: I18n.tr("Đang nén"), extract: I18n.tr("Đang giải nén"), cloud: I18n.tr("Đang tải về") })[op] ?? I18n.tr("Đang làm…");
    }

    visible: wanted && t !== null && t.worked > 400
    width: 340
    height: body.implicitHeight + Theme.padding.large * 2
    radius: Theme.rounding.large
    color: Theme.colors.m3surfaceContainerHigh
    border.width: 1
    border.color: Theme.colors.m3outlineVariant

    MouseArea { anchors.fill: parent; hoverEnabled: true }
    ColumnLayout {
        id: body
        anchors { left: parent.left; right: parent.right; top: parent.top; margins: Theme.padding.large }
        spacing: Theme.spacing.small

        RowLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            StyledText { Layout.fillWidth: true; text: root.title; font.weight: Font.Medium; elide: Text.ElideRight; marquee: false }
            StyledText { text: root.t ? Math.floor(root.t.share * 100) + "%" : ""; font.weight: Font.Medium; color: Theme.colors.m3primary; marquee: false }
            IconButton { visible: root.jobs.canPause; icon: root.jobs.paused ? "play_arrow" : "pause"; iconSize: 18; tooltip: root.jobs.paused ? I18n.tr("Tiếp tục") : I18n.tr("Tạm dừng"); onClicked: root.jobs.pause(!root.jobs.paused) }
            IconButton { icon: "close"; iconSize: 18; tooltip: I18n.tr("Dừng"); onClicked: root.jobs.cancel() }
        }
        StyledText {
            Layout.fillWidth: true
            text: root.t ? root.t.name : ""
            size: "small"
            elide: Text.ElideMiddle
            marquee: false
            color: Theme.colors.m3onSurfaceVariant
        }
        StyledRect {
            Layout.fillWidth: true
            implicitHeight: 64
            radius: Theme.rounding.small
            color: Theme.colors.m3surfaceContainerLowest
            clip: true
            Row {
                id: graph
                anchors { fill: parent; margins: 4 }
                readonly property var shape: O.graphShape(root.t)
                spacing: 1
                Repeater {
                    model: O.GRAPH_STEPS
                    Rectangle {
                        required property int index
                        readonly property real v: graph.shape[index] ?? 0
                        anchors.bottom: parent?.bottom
                        width: (graph.width - (O.GRAPH_STEPS - 1)) / O.GRAPH_STEPS
                        height: index < graph.shape.length ? Math.max(2, v * graph.height) : 2
                        radius: 1
                        color: index < graph.shape.length ? Theme.colors.m3primary : Theme.colors.m3outlineVariant
                        opacity: index < graph.shape.length ? (index === graph.shape.length - 1 ? 1 : 0.55) : 0.5
                    }
                }
            }
        }
        RowLayout {
            Layout.fillWidth: true
            StyledText { Layout.fillWidth: true; text: root.brief; size: "small"; marquee: false; elide: Text.ElideRight }
            StyledText {
                size: "small"
                marquee: false
                color: Theme.colors.m3onSurfaceVariant
                text: !root.t ? "" : [root.t.allFiles > 1 ? I18n.tr("%1 / %2 tệp").arg(root.t.files).arg(root.t.allFiles) : "", root.t.allBytes > 0 ? LS.sizeText(root.t.bytes) + " / " + LS.sizeText(root.t.allBytes) : ""].filter(x => x).join("  ·  ")
            }
        }
    }
}
