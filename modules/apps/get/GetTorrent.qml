import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../../lib/downloads.js" as D
import "../../../lib/sysinfo.js" as Sys

Item {
    id: root

    property var jobs: []
    property int jobId: 0
    readonly property var job: jobId ? jobs.find(j => j.id === jobId) ?? null : null
    property var files: null
    property var detail: null
    property string tab: "files"
    property var want: []
    readonly property bool open: jobId !== 0
    readonly property var tree: files ? D.fileTree(files.files, want, files.got) : []
    readonly property bool picking: files !== null && files.pick === true
    readonly property bool changed: files !== null && JSON.stringify(want) !== JSON.stringify(files.want || [])
    signal asked(var order)
    signal closed()

    function show(j: var): void { jobId = j.id; files = null; detail = null; tab = "files"; want = []; ask(); }
    onJobChanged: if (jobId && !job) leave()
    function ask(): void { if (jobId) { asked({ op: "files", id: jobId }); if (tab !== "files") asked({ op: "detail", id: jobId }); } }
    function filed(m: var): void {
        const chosen = D.chosenFrom(m);
        if (!jobId || m.id !== jobId || !chosen) return;
        const first = files === null;
        files = m;
        if (first || !changed) want = chosen;
    }
    function detailed(m: var): void { if (jobId && m.id === jobId) detail = m; }
    function leave(): void { jobId = 0; files = null; detail = null; closed(); }
    function accept(): void {
        if (picking || changed) asked({ op: "want", id: jobId, want: want });
        leave();
    }
    function flip(i: int): void { const w = want.slice(); w[i] = !w[i]; want = w; }

    visible: open
    anchors.fill: parent
    z: 55

    Timer { running: root.open; interval: 2000; repeat: true; onTriggered: root.ask() }
    Rectangle { anchors.fill: parent; color: Theme.colors.m3surface }
    MouseArea { anchors.fill: parent; hoverEnabled: true; onWheel: {} }

    ColumnLayout {
        anchors { fill: parent; margins: Theme.padding.normal }
        spacing: Theme.spacing.normal
        RowLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            IconButton { icon: "arrow_back"; tooltip: I18n.tr("Quay lại"); onClicked: root.leave() }
            StyledText { Layout.fillWidth: true; text: root.job ? root.job.name : ""; elide: Text.ElideMiddle; size: "larger"; font.weight: Font.Medium }
        }
        RowLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            Repeater {
                model: ["files", "trackers", "peers", "info"]
                Chip {
                    required property string modelData
                    text: ({ files: I18n.tr("Tệp"), trackers: I18n.tr("Tracker"), peers: I18n.tr("Người chia sẻ"), info: I18n.tr("Thông tin") })[modelData]
                    selected: root.tab === modelData
                    onClicked: { root.tab = modelData; root.ask(); }
                }
            }
            Item { Layout.fillWidth: true }
        }
        StyledText {
            visible: root.files === null
            Layout.fillWidth: true; wrapMode: Text.Wrap; color: Theme.colors.m3onSurfaceVariant
            text: I18n.tr("Đang lấy thông tin torrent…")
        }
        StyledText {
            visible: root.picking && root.tab === "files"
            Layout.fillWidth: true; wrapMode: Text.Wrap; color: Theme.colors.m3primary
            text: I18n.tr("Chọn các tệp cần tải rồi bấm Tải xuống")
        }
        RowLayout {
            visible: root.files !== null && root.tab === "files"
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            Chip { icon: "select_all"; text: I18n.tr("Chọn hết"); onClicked: root.want = D.wantAll(root.tree, root.files.files.length, true) }
            Chip { icon: "deselect"; text: I18n.tr("Bỏ hết"); onClicked: root.want = D.wantAll(root.tree, root.files.files.length, false) }
            Item { Layout.fillWidth: true }
            StyledText { text: I18n.tr("Tải theo thứ tự"); size: "small"; color: Theme.colors.m3onSurfaceVariant }
            StyledSwitch { real: root.files?.sequential === true; onToggled: root.asked({ op: "sequential", id: root.jobId, on: checked }) }
        }
        ListView {
            visible: root.files !== null && root.tab === "files"
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            spacing: 2
            boundsBehavior: Flickable.StopAtBounds
            model: root.tree.length
            delegate: StyledRect {
                id: file
                required property int index
                readonly property var f: root.tree[index] ?? ({ index: 0, name: "", dir: "", size: 0, part: 0 })
                readonly property bool on: root.want[f.index] === true
                width: ListView.view.width
                implicitHeight: fileBody.implicitHeight + Theme.padding.small * 2
                radius: Theme.rounding.small
                color: on ? Theme.colors.m3surfaceContainerHigh : Theme.colors.m3surfaceContainer
                MouseArea { anchors.fill: parent; onClicked: root.flip(file.f.index) }
                RowLayout {
                    id: fileBody
                    anchors { left: parent.left; right: parent.right; verticalCenter: parent.verticalCenter; margins: Theme.padding.normal }
                    spacing: Theme.spacing.normal
                    MaterialIcon { icon: file.on ? "check_box" : "check_box_outline_blank"; color: file.on ? Theme.colors.m3primary : Theme.colors.m3outline }
                    ColumnLayout {
                        Layout.fillWidth: true
                        spacing: 0
                        StyledText { Layout.fillWidth: true; text: file.f.name; elide: Text.ElideMiddle }
                        StyledText { visible: file.f.dir !== ""; Layout.fillWidth: true; text: file.f.dir; size: "small"; elide: Text.ElideMiddle; color: Theme.colors.m3onSurfaceVariant }
                    }
                    StyledText { text: (file.f.part > 0 ? Math.floor(file.f.part * 100) + "%  ·  " : "") + Sys.formatBytes(file.f.size); size: "small"; color: Theme.colors.m3onSurfaceVariant }
                }
            }
        }
        ListView {
            visible: root.tab === "trackers"
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            spacing: 2
            model: root.detail ? root.detail.trackers.length : 0
            delegate: StyledRect {
                id: tracker
                required property int index
                readonly property var t: root.detail.trackers[index] ?? ({})
                width: ListView.view.width
                implicitHeight: trackerBody.implicitHeight + Theme.padding.small * 2
                radius: Theme.rounding.small
                color: Theme.colors.m3surfaceContainer
                ColumnLayout {
                    id: trackerBody
                    anchors { left: parent.left; right: parent.right; verticalCenter: parent.verticalCenter; margins: Theme.padding.normal }
                    spacing: 0
                    StyledText { Layout.fillWidth: true; text: tracker.t.url ?? ""; elide: Text.ElideMiddle }
                    StyledText {
                        Layout.fillWidth: true; size: "small"; elide: Text.ElideRight
                        color: tracker.t.working ? Theme.colors.m3primary : Theme.colors.m3onSurfaceVariant
                        text: [tracker.t.updating ? I18n.tr("Đang hỏi") : tracker.t.working ? I18n.tr("Đang hoạt động") : I18n.tr("Chưa liên lạc được"),
                               tracker.t.seeds >= 0 ? I18n.tr("%1 nguồn đủ").arg(tracker.t.seeds) : "",
                               tracker.t.leeches >= 0 ? I18n.tr("%1 đang tải").arg(tracker.t.leeches) : "",
                               tracker.t.peers >= 0 ? I18n.tr("%1 đã tải xong").arg(tracker.t.peers) : "",
                               tracker.t.message ?? ""].filter(x => x).join("  ·  ")
                    }
                }
            }
        }
        ListView {
            visible: root.tab === "peers"
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            spacing: 2
            model: root.detail ? root.detail.peers.length : 0
            delegate: StyledRect {
                id: peer
                required property int index
                readonly property var p: root.detail.peers[index] ?? ({})
                width: ListView.view.width
                implicitHeight: peerBody.implicitHeight + Theme.padding.small * 2
                radius: Theme.rounding.small
                color: Theme.colors.m3surfaceContainer
                RowLayout {
                    id: peerBody
                    anchors { left: parent.left; right: parent.right; verticalCenter: parent.verticalCenter; margins: Theme.padding.normal }
                    spacing: Theme.spacing.normal
                    MaterialIcon { icon: peer.p.seed ? "cloud_done" : "person"; color: Theme.colors.m3onSurfaceVariant }
                    ColumnLayout {
                        Layout.fillWidth: true
                        spacing: 0
                        StyledText { Layout.fillWidth: true; text: (peer.p.host ?? "") + ":" + (peer.p.port ?? ""); elide: Text.ElideRight }
                        StyledText { Layout.fillWidth: true; text: peer.p.client ?? ""; size: "small"; elide: Text.ElideRight; color: Theme.colors.m3onSurfaceVariant }
                    }
                    StyledText {
                        size: "small"; color: Theme.colors.m3onSurfaceVariant
                        text: Math.floor((peer.p.progress ?? 0) * 100) + "%  ·  ↓ " + Sys.formatBytes(peer.p.down ?? 0) + "/s  ·  ↑ " + Sys.formatBytes(peer.p.up ?? 0) + "/s"
                    }
                }
            }
        }
        StyledText {
            visible: (root.tab === "trackers" || root.tab === "peers") && root.detail !== null && root.detail[root.tab].length === 0
            Layout.fillWidth: true; wrapMode: Text.Wrap; color: Theme.colors.m3onSurfaceVariant
            text: root.tab === "trackers" ? I18n.tr("Không có tracker nào") : I18n.tr("Chưa nối với ai")
        }
        Flickable {
            visible: root.tab === "info" && root.files !== null
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            contentHeight: infoBody.implicitHeight
            boundsBehavior: Flickable.StopAtBounds
            Column {
                id: infoBody
                width: parent.width
                spacing: Theme.spacing.small
                Repeater {
                    model: {
                        const i = root.files?.info ?? {}, h = root.detail?.health ?? null;
                        return [[I18n.tr("Dung lượng"), Sys.formatBytes(root.tree.reduce((n, f) => n + f.size, 0))],
                                [I18n.tr("Số tệp"), String(root.tree.length)],
                                [I18n.tr("Mã băm v1"), i.v1 ?? ""],
                                [I18n.tr("Mã băm v2"), i.v2 ?? ""],
                                [I18n.tr("Số mảnh"), i.pieces ? i.pieces + " × " + Sys.formatBytes(i.piece) : ""],
                                [I18n.tr("Phiên bản"), [i.v1 ? "v1" : "", i.v2 ? "v2" : ""].filter(x => x).join(" + ")],
                                [I18n.tr("Riêng tư"), i.private ? I18n.tr("Có, chỉ dùng tracker của torrent") : ""],
                                [I18n.tr("Ngày tạo"), i.created > 0 ? new Date(i.created * 1000).toLocaleString(Qt.locale(), Locale.ShortFormat) : ""],
                                [I18n.tr("Người tạo"), i.creator ?? ""],
                                [I18n.tr("Ghi chú"), i.comment ?? ""],
                                [I18n.tr("Nguồn đủ / người đang tải"), h ? D.swarm(h) : ""],
                                [I18n.tr("Bản sao sẵn có"), h && h.copies > 0 ? h.copies.toFixed(2) : ""],
                                [I18n.tr("Đã tải về / gửi đi"), h ? Sys.formatBytes(h.down) + " / " + Sys.formatBytes(h.up) : root.job ? Sys.formatBytes(root.job.sent ?? 0) : ""],
                                [I18n.tr("Tỉ lệ chia sẻ"), h && h.down > 0 ? (h.up / h.down).toFixed(2) : ""],
                                [I18n.tr("Báo tracker lần tới"), h && h.next > 0 ? D.clock(h.next) : ""],
                                [I18n.tr("Nguồn"), root.job ? root.job.url : ""]].filter(r => r[1]);
                    }
                    Column {
                        required property var modelData
                        width: infoBody.width
                        StyledText { text: modelData[0]; size: "small"; color: Theme.colors.m3onSurfaceVariant }
                        StyledText { width: parent.width; text: modelData[1]; wrapMode: Text.WrapAnywhere; textFormat: Text.PlainText }
                    }
                }
            }
        }
        RowLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            StyledText {
                Layout.fillWidth: true; size: "small"; color: Theme.colors.m3onSurfaceVariant
                text: root.files ? I18n.tr("Đã chọn %1").arg(Sys.formatBytes(D.wantedSize(root.tree, root.want))) : ""
            }
            Chip { text: I18n.tr("Đóng"); onClicked: root.leave() }
            Chip {
                visible: root.picking || root.changed
                selected: true
                enabled: root.want.indexOf(true) >= 0
                opacity: enabled ? 1 : 0.5
                text: root.picking ? I18n.tr("Tải xuống") : I18n.tr("Lưu lựa chọn")
                onClicked: root.accept()
            }
        }
    }
}
