import QtQuick
import QtQuick.Layouts
import QtQuick.Shapes
import qs.theme
import qs.services
import qs.components
import "../../../lib/fileops.js" as O
import "../../../lib/filebrowser.js" as FB
import "../../../lib/localsend.js" as LS

StyledRect {
    id: root

    required property var jobs
    required property int jobId
    property string home: ""
    property bool open: true
    property bool showSpeed: false
    readonly property int edge: open ? 18 : 12
    signal toggled()
    signal speedToggled()

    readonly property var job: jobs.jobs[jobId] ?? null
    readonly property var t: jobs.tracks[jobId] ?? null
    readonly property bool paused: !!job && job.paused === true
    readonly property bool pausable: !!job && O.pausable(job.op)
    readonly property bool asking: jobs.clashes.some(c => c.id === jobId)
    readonly property bool moving: !!t && !t.flushing && !paused && !asking
    readonly property string speed: moving && t.rate > 0 ? LS.sizeText(t.rate) + "/s" : ""
    readonly property bool ending: moving && t.share >= 1
    readonly property var leftParts: moving && !ending ? O.leftText(t.left) : null
    readonly property string timeLeft: !leftParts ? "" : leftParts.length > 2 ? I18n.tr(leftParts[0]).arg(leftParts[1]).arg(leftParts[2]) : I18n.tr(leftParts[0]).arg(leftParts[1])
    readonly property string doing: !job ? "" : ({ copy: I18n.tr("Đang chép"), move: I18n.tr("Đang chuyển"), pack: I18n.tr("Đang nén"), extract: I18n.tr("Đang giải nén"), cloud: I18n.tr("Đang tải về") })[job.op] ?? I18n.tr("Đang làm…")
    readonly property string what: !t ? "" : t.allFiles > 1 ? I18n.tr("%1 tệp").arg(t.allFiles) : t.name
    readonly property string places: !job ? "" : [job.from, job.to].filter(p => p !== "").map(p => placeName(p)).join("  →  ")
    readonly property string headline: asking ? I18n.tr("Đang chờ bạn trả lời") : paused ? I18n.tr("Đang tạm dừng") : t && t.flushing ? I18n.tr("Đang ghi nốt ra ổ…") : ending ? I18n.tr("Đang hoàn tất…") : timeLeft || I18n.tr("Đang tính thời gian…")

    function placeName(p: string): string {
        const at = FB.title(p, home);
        return at.kind === "home" ? I18n.tr("Thư mục nhà") : at.kind === "root" ? I18n.tr("Máy tính này") : at.name;
    }

    height: (open ? full.implicitHeight : brief.implicitHeight) + edge * 2
    radius: Theme.rounding.large
    color: Theme.colors.m3surfaceContainerHigh
    border.width: 1
    border.color: Theme.colors.m3outlineVariant

    MouseArea { anchors.fill: parent; hoverEnabled: true; onClicked: if (!root.open) root.toggled() }

    RowLayout {
        id: brief
        visible: !root.open
        anchors { left: parent.left; right: parent.right; verticalCenter: parent.verticalCenter; leftMargin: 18; rightMargin: 12 }
        spacing: Theme.spacing.small
        ColumnLayout {
            Layout.fillWidth: true
            spacing: 6
            StyledText {
                Layout.fillWidth: true
                text: root.asking || root.paused ? [root.headline, root.what].filter(x => x).join("  ·  ") : [root.doing, root.speed, root.timeLeft].filter(x => x).join("  ·  ")
                marquee: false
            }
            JobBar { Layout.fillWidth: true; implicitHeight: 4; share: root.t ? root.t.share : 0; idle: root.paused }
        }
        IconButton { visible: root.pausable; icon: root.paused ? "play_arrow" : "pause"; iconSize: 20; tooltip: root.paused ? I18n.tr("Tiếp tục") : I18n.tr("Tạm dừng"); onClicked: root.jobs.pause(root.jobId, !root.paused) }
        IconButton { icon: "expand_less"; iconSize: 20; tooltip: I18n.tr("Mở rộng"); onClicked: root.toggled() }
    }

    ColumnLayout {
        id: full
        visible: root.open
        anchors { left: parent.left; right: parent.right; top: parent.top; margins: root.edge }
        spacing: Theme.spacing.small

        RowLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.normal
            StyledRect {
                implicitWidth: 42; implicitHeight: 42
                radius: Theme.rounding.normal
                color: Theme.colors.m3surfaceContainerHighest
                MaterialIcon { anchors.centerIn: parent; icon: !root.job ? "" : ({ copy: "content_copy", move: "drive_file_move", pack: "folder_zip", extract: "unarchive", cloud: "cloud_download" })[root.job.op] ?? "pending"; font.pixelSize: 22; color: Theme.colors.m3primary }
            }
            ColumnLayout {
                Layout.fillWidth: true
                spacing: 2
                StyledText { Layout.fillWidth: true; text: [root.doing, root.what].filter(x => x).join(" "); font.weight: Font.DemiBold; elide: Text.ElideMiddle; marquee: false }
                StyledText { Layout.fillWidth: true; visible: text !== ""; text: root.places; size: "small"; elide: Text.ElideMiddle; marquee: false; color: Theme.colors.m3onSurfaceVariant }
            }
            IconButton { Layout.alignment: Qt.AlignTop; icon: "expand_more"; iconSize: 20; tooltip: I18n.tr("Thu gọn"); onClicked: root.toggled() }
        }
        RowLayout {
            Layout.fillWidth: true
            Layout.topMargin: Theme.spacing.small
            StyledText { Layout.fillWidth: true; text: root.headline; font.pixelSize: Math.round(Theme.fontSize.larger * (root.timeLeft ? 1.5 : 1.2)); font.weight: Font.Bold; marquee: false }
            StyledText { Layout.alignment: Qt.AlignBottom; text: root.t ? Math.floor(root.t.share * 100) + "%" : ""; size: "larger"; font.weight: Font.DemiBold; color: Theme.colors.m3primary; marquee: false }
        }
        JobBar { Layout.fillWidth: true; implicitHeight: 8; share: root.t ? root.t.share : 0; idle: root.paused }
        RowLayout {
            Layout.fillWidth: true
            visible: root.t !== null
            StyledText { Layout.fillWidth: true; size: "small"; marquee: false; color: Theme.colors.m3onSurfaceVariant; text: root.t && root.t.allBytes > 0 ? LS.sizeText(root.t.bytes) + " / " + LS.sizeText(root.t.allBytes) : "" }
            StyledText { size: "small"; marquee: false; color: Theme.colors.m3onSurfaceVariant; text: root.t && root.t.allFiles > 1 ? I18n.tr("%1 / %2 tệp").arg(root.t.files).arg(root.t.allFiles) : "" }
        }
        Item {
            id: graph
            Layout.fillWidth: true
            implicitHeight: 64
            visible: root.showSpeed && root.t !== null
            readonly property var points: visible ? O.trailPoints(root.t, width, height) : []
            Shape {
                anchors.fill: parent
                visible: graph.points.length > 1
                preferredRendererType: Shape.CurveRenderer
                ShapePath {
                    strokeColor: "transparent"
                    fillGradient: LinearGradient {
                        x1: 0; y1: 0; x2: 0; y2: graph.height
                        GradientStop { position: 0; color: Qt.alpha(Theme.colors.m3primary, 0.35) }
                        GradientStop { position: 1; color: Qt.alpha(Theme.colors.m3primary, 0) }
                    }
                    PathPolyline { path: graph.points.length > 1 ? [Qt.point(0, graph.height)].concat(graph.points.map(p => Qt.point(p.x, p.y)), [Qt.point(graph.width, graph.height)]) : [] }
                }
                ShapePath {
                    strokeColor: Theme.colors.m3primary; strokeWidth: 2; fillColor: "transparent"
                    capStyle: ShapePath.RoundCap; joinStyle: ShapePath.RoundJoin
                    PathPolyline { path: graph.points.map(p => Qt.point(p.x, p.y)) }
                }
            }
        }
        RowLayout {
            Layout.fillWidth: true
            Layout.topMargin: Theme.spacing.small
            spacing: Theme.spacing.small
            StyledRect {
                visible: root.t !== null && (root.t.rate > 0 || root.showSpeed)
                implicitWidth: pace.implicitWidth + Theme.padding.normal * 2
                implicitHeight: 38
                radius: Theme.rounding.full
                color: "transparent"
                Row {
                    id: pace
                    anchors.centerIn: parent
                    spacing: 4
                    StyledText { anchors.verticalCenter: parent.verticalCenter; text: root.speed || I18n.tr("Tốc độ"); font.weight: Font.Medium; marquee: false }
                    MaterialIcon { anchors.verticalCenter: parent.verticalCenter; icon: root.showSpeed ? "expand_less" : "expand_more"; font.pixelSize: 18; color: Theme.colors.m3onSurfaceVariant }
                }
                StateLayer { id: paceHover; onActivated: root.speedToggled() }
                Tooltip { target: parent; text: I18n.tr("Biểu đồ tốc độ 30 giây gần nhất"); hovered: paceHover.hovered }
            }
            Item { Layout.fillWidth: true }
            JobButton { text: I18n.tr("Dừng"); icon: "stop"; tone: "danger"; onClicked: root.jobs.cancel(root.jobId) }
            JobButton { visible: root.pausable; text: root.paused ? I18n.tr("Tiếp tục") : I18n.tr("Tạm dừng"); icon: root.paused ? "play_arrow" : "pause"; tone: "main"; onClicked: root.jobs.pause(root.jobId, !root.paused) }
        }
    }
}
