import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/sysinfo.js" as Sys
import "../../lib/processes.js" as Ps
import "../../lib/gpuprocs.js" as Gpu
import "../../lib/perfextra.js" as PE
import "../../lib/proc.js" as Proc

ColumnLayout {
    id: root

    property bool want: false
    property int refreshMs: 2000
    readonly property var view: Sys.perfView(Config.get("dashboard.perf", ({})))
    readonly property var from: Gpu.sources(SysInfo.probe)
    property var all: []
    property var parents: ({})
    property var pmonTable: ({})
    property var fdTable: ({})
    property var fdLast: null
    property var pioLast: null
    property var pioTable: ({})
    property var ssLast: null
    property var netTable: ({})
    property real lastSampleMs: 0
    property bool allUsers: false
    property bool treeMode: false
    property string query: ""
    property int samples: 0
    readonly property var gpuTable: Gpu.together(pmonTable, fdTable)
    property var known: ({ gpu: false, vram: false })
    readonly property bool hasGpu: known.gpu || known.vram
    readonly property bool hasVram: known.vram
    readonly property string missing: Gpu.missing(known, samples)
    onGpuTableChanged: known = Gpu.seen(known, gpuTable)
    readonly property var list: Ps.withIo(Ps.withGpu(all, gpuTable), pioTable, netTable)
    readonly property var rows: Ps.filterRows(view.group ? Ps.sorted(Ps.byApp(list, parents), view.sort) : (treeMode ? Ps.asTree(list, parents, view.sort) : Ps.sorted(Ps.alone(list), view.sort)), query)
    readonly property real stopSpace: stopWidth.implicitWidth
    property bool more: false
    property string opened: ""
    property string menu: ""
    property string asking: ""
    property var inspected: null
    property var inspectedDetail: null
    property string errorMsg: ""
    readonly property int shellPid: Quickshell.processId
    property int cores: 0
    property var termed: ({})

    spacing: 2

    onWantChanged: if (!want) { pmonTable = {}; fdTable = {}; fdLast = null; samples = 0; menu = ""; asking = ""; }

    function forced(row: var): bool { return row.marks.every(p => !!termed[p]); }
    function stop(row: var): void {
        if (asking !== row.key) { asking = row.key; askReset.restart(); return; }
        asking = "";
        const argv = Ps.stopArgv(row, forced(row), all, shellPid);
        if (!argv) return;
        run(argv);
        const t = Object.assign({}, termed);
        for (const p of row.marks) t[p] = true;
        termed = t;
    }
    function run(argv: var): void {
        if (!argv || killer.running) return;
        errorMsg = "";
        killer.command = argv;
        killer.running = true;
    }
    function inspect(row: var): void {
        if (!row) return;
        if (inspected && inspected.pid === row.pid) { inspected = null; inspectedDetail = null; return; }
        inspected = row;
        inspectedDetail = null;
        const argv = PE.procDetailArgv(row.pid);
        if (!argv) return;
        detailProc.command = Proc.run(argv);
        detailProc.running = true;
    }
    function percent(v: var): string { return v === null || v === undefined ? "—" : Number(v).toFixed(v >= 10 ? 0 : 1) + "%"; }
    function bytes(v: var): string { return v === null || v === undefined ? "—" : Sys.formatBytes(v); }

    Timer { id: askReset; interval: 4000; onTriggered: root.asking = "" }
    Process { running: true; command: Proc.run(["nproc"]); stdout: StdioCollector { onStreamFinished: root.cores = parseInt(text) || 0 } }
    Process {
        id: killer
        stderr: StdioCollector { id: killErr }
        onExited: code => {
            root.errorMsg = PE.procActionError(code, killErr.text);
            if (root.want && !sampler.running) sampler.running = true;
        }
    }
    Process {
        id: detailProc
        stdout: StdioCollector { onStreamFinished: root.inspectedDetail = PE.parseProcDetail(text) }
    }
    Process {
        id: sampler
        command: Ps.sampleArgv(Paths.user, (root.from.fdinfo ? Gpu.FD_SH + "; " : "") + PE.PROC_EXTRA_SH, root.allUsers)
        stdout: StdioCollector {
            onStreamFinished: {
                if (!root.want || root.asking !== "") return;
                const nowMs = Date.now();
                const dt = root.lastSampleMs > 0 ? Math.max(0.5, (nowMs - root.lastSampleMs) / 1000) : 3;
                root.lastSampleMs = nowMs;
                const s = Ps.sample(text);
                const io = Ps.sampleIo(text);
                const pioCur = PE.parseProcIo(io.pio);
                root.pioTable = PE.procIoRates(root.pioLast, pioCur, dt);
                root.pioLast = pioCur;
                const ssCur = PE.parseSsNet(io.ssio);
                root.netTable = PE.procNetRates(root.ssLast, ssCur, dt);
                root.ssLast = ssCur;
                if (root.from.fdinfo) {
                    const now = Gpu.fdinfo(s.gpu, root.from.pmon);
                    root.fdTable = Gpu.fromFdinfo(root.fdLast, now);
                    root.fdLast = now;
                }
                root.parents = s.parent;
                root.all = s.list;
                root.samples++;
            }
        }
    }
    Timer {
        running: root.want && root.refreshMs > 0 && root.asking === "" && root.menu === ""
        repeat: true; triggeredOnStart: true; interval: Math.max(1000, root.refreshMs)
        onTriggered: if (!sampler.running) sampler.running = true
    }
    Process {
        running: root.want && root.from.pmon && !!SysInfo.gpu && !Idle.screensOff
        command: Proc.guarded(Gpu.PMON)
        stdout: SplitParser {
            onRead: line => {
                const h = Gpu.pmonHeader(line);
                if (h) burst.header = h;
                else burst.lines.push(line);
                burst.restart();
            }
        }
        onExited: root.pmonTable = {}
    }
    Timer {
        id: burst
        property var header: null
        property var lines: []
        interval: 200
        onTriggered: {
            if (lines.length && root.want && root.asking === "") root.pmonTable = Gpu.pmon(header, lines);
            lines = [];
        }
    }

    RowLayout {
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        StyledText { Layout.fillWidth: true; text: root.allUsers ? I18n.tr("Tất cả tiến trình") : (root.view.group ? I18n.tr("Ứng dụng của bạn") : I18n.tr("Tiến trình của bạn")); font.weight: Font.DemiBold }
        Chip {
            icon: "group"
            text: I18n.tr("Mọi người dùng")
            selected: root.allUsers
            onClicked: { root.allUsers = !root.allUsers; if (!sampler.running) sampler.running = true; }
        }
        Chip {
            icon: "account_tree"
            text: I18n.tr("Cây tiến trình")
            selected: root.treeMode && !root.view.group
            onClicked: {
                root.menu = ""; root.asking = "";
                if (root.view.group) { Config.set("dashboard.perf.group", false); root.treeMode = true; }
                else root.treeMode = !root.treeMode;
            }
        }
        Chip {
            icon: "stacks"
            text: I18n.tr("Gom theo ứng dụng")
            selected: root.view.group
            onClicked: { root.menu = ""; root.asking = ""; if (!root.view.group) root.treeMode = false; Config.set("dashboard.perf.group", !root.view.group); }
        }
    }
    StyledRect {
        visible: root.errorMsg !== ""
        Layout.fillWidth: true
        implicitHeight: procErrRow.implicitHeight + 12
        radius: Theme.rounding.small
        color: Theme.colors.m3errorContainer
        RowLayout {
            id: procErrRow
            anchors.left: parent.left; anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter
            anchors.leftMargin: Theme.padding.normal; anchors.rightMargin: Theme.padding.small
            StyledText { Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onErrorContainer; text: I18n.tr(root.errorMsg) }
            IconButton { icon: "close"; padding: 4; onClicked: root.errorMsg = "" }
        }
    }
    StyledRect {
        Layout.fillWidth: true
        implicitHeight: 34
        radius: Theme.rounding.small
        color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
        RowLayout {
            anchors.fill: parent
            anchors.leftMargin: Theme.padding.normal
            anchors.rightMargin: Theme.padding.small
            spacing: Theme.spacing.small
            MaterialIcon { icon: "search"; font.pixelSize: 18; color: Theme.colors.m3onSurfaceVariant }
            TextInput {
                id: procSearch
                Layout.fillWidth: true
                color: Theme.colors.m3onSurface
                font.family: Theme.fontFamily
                font.pixelSize: Theme.fontSize.normal
                selectByMouse: true
                text: root.query
                onTextChanged: root.query = text
                StyledText {
                    visible: procSearch.text === ""
                    text: I18n.tr("Tìm tiến trình theo tên hoặc PID…")
                    color: Theme.colors.m3outline
                }
            }
            IconButton { visible: root.query !== ""; icon: "close"; padding: 4; onClicked: root.query = "" }
        }
    }
    StyledText {
        Layout.fillWidth: true; Layout.bottomMargin: 4; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: I18n.tr("Bấm tên cột để xếp. CPU = phần trăm của cả máy (%1 luồng); RAM của một ứng dụng chỉ tính phần dùng chung một lần. Cột Mạng dùng ss nên chỉ tính TCP (chưa gồm UDP/QUIC); tiến trình không đọc được ghi —.").arg(root.cores || "?")
              + (root.missing !== "" ? "\n" + (root.missing === "percent" ? I18n.tr("Card này không cho số phần trăm GPU theo từng tiến trình.") : I18n.tr("Card này không cho số GPU theo từng tiến trình.")) : "")
    }
    StyledRect {
        visible: root.inspected !== null
        Layout.fillWidth: true
        implicitHeight: procDetCol.implicitHeight + Theme.padding.normal * 2
        radius: Theme.rounding.small
        color: Theme.tint(Theme.colors.m3surfaceContainerHighest)
        ColumnLayout {
            id: procDetCol
            anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
            anchors.margins: Theme.padding.normal
            spacing: 4
            RowLayout {
                Layout.fillWidth: true
                StyledText {
                    Layout.fillWidth: true
                    font.weight: Font.DemiBold
                    text: root.inspected ? (root.inspected.name + " · PID " + root.inspected.pid + " · nice " + root.inspected.nice) : ""
                }
                IconButton { icon: "close"; padding: 4; onClicked: { root.inspected = null; root.inspectedDetail = null; } }
            }
            StyledText {
                visible: !!root.inspectedDetail && root.inspectedDetail.cmd !== ""
                Layout.fillWidth: true; wrapMode: Text.WrapAnywhere; size: "small"; font.family: Theme.monoFamily
                text: root.inspectedDetail ? root.inspectedDetail.cmd : ""
            }
            StyledText {
                visible: !!root.inspectedDetail
                Layout.fillWidth: true; size: "small"; color: Theme.colors.m3onSurfaceVariant
                text: root.inspectedDetail
                    ? (I18n.tr("Luồng: ") + root.inspectedDetail.threads + " · FD: " + root.inspectedDetail.fds
                       + (root.inspectedDetail.cwd ? " · " + I18n.tr("Thư mục: ") + root.inspectedDetail.cwd : ""))
                    : ""
            }
        }
    }
    RowLayout {
        Layout.fillWidth: true
        Layout.leftMargin: Theme.padding.normal
        Layout.rightMargin: Theme.padding.small
        spacing: Theme.spacing.normal
        StyledText { Layout.fillWidth: true; text: I18n.tr("Tên"); size: "small"; color: Theme.colors.m3outline }
        StyledText { visible: !root.view.group; Layout.preferredWidth: 64; horizontalAlignment: Text.AlignRight; text: "PID"; size: "small"; color: Theme.colors.m3outline }
        PerfColumn { text: "CPU"; by: "cpu"; sort: root.view.sort; Layout.preferredWidth: 56 }
        PerfColumn { text: "RAM"; by: "mem"; sort: root.view.sort; Layout.preferredWidth: 80 }
        PerfColumn { text: I18n.tr("Đĩa"); by: "io"; sort: root.view.sort; Layout.preferredWidth: 76 }
        PerfColumn { text: I18n.tr("Mạng"); by: "net"; sort: root.view.sort; Layout.preferredWidth: 76 }
        PerfColumn { text: "GPU"; by: "gpu"; sort: root.view.sort; visible: root.hasGpu; Layout.preferredWidth: 56 }
        PerfColumn { text: "VRAM"; by: "vram"; sort: root.view.sort; visible: root.hasVram; Layout.preferredWidth: 80 }
        Item { Layout.preferredWidth: stopWidth.implicitWidth; Layout.preferredHeight: 1 }
        Chip { id: stopWidth; visible: false; icon: "dangerous"; text: I18n.tr("Buộc dừng") }
    }
    ListView {
        Layout.fillWidth: true
        Layout.preferredHeight: root.more ? Math.min(contentHeight, 480) : contentHeight
        clip: true
        spacing: 2
        interactive: root.more
        boundsBehavior: Flickable.StopAtBounds
        model: ScriptModel { objectProp: "key"; values: root.more ? root.rows : Ps.shown(root.rows, 8) }
        delegate: PerfRow { table: root }
    }
    Chip {
        visible: root.rows.length > 8
        Layout.alignment: Qt.AlignHCenter
        Layout.topMargin: 4
        icon: root.more ? "expand_less" : "expand_more"
        text: root.more ? I18n.tr("Thu gọn") : I18n.tr("Xem thêm")
        onClicked: root.more = !root.more
    }
}
