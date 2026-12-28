import QtQuick
import QtQuick.Layouts
import Quickshell.Io
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/sysinfo.js" as Sys
import "../../lib/processes.js" as Ps
import "../../lib/gpuprocs.js" as Gpu
import "../../lib/proc.js" as Proc

ColumnLayout {
    id: root

    property bool want: false
    readonly property var view: Sys.perfView(Config.get("dashboard.perf", ({})))
    readonly property var from: Gpu.sources(SysInfo.probe)
    property var all: []
    property var parents: ({})
    property var pmonTable: ({})
    property var fdTable: ({})
    property var fdLast: null
    property int samples: 0
    readonly property var gpuTable: Gpu.together(pmonTable, fdTable)
    property var known: ({ gpu: false, vram: false })
    readonly property bool hasGpu: known.gpu || known.vram
    readonly property bool hasVram: known.vram
    readonly property string missing: Gpu.missing(known, samples)
    onGpuTableChanged: known = Gpu.seen(known, gpuTable)
    readonly property var list: Ps.withGpu(all, gpuTable)
    readonly property var rows: Ps.sorted(view.group ? Ps.byApp(list, parents) : Ps.alone(list), view.sort)
    readonly property real stopSpace: stopWidth.implicitWidth
    property bool more: false
    property string opened: ""
    property string menu: ""
    property string asking: ""
    property int shellPid: 0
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
        killer.command = argv;
        killer.running = true;
    }
    function percent(v: var): string { return v === null || v === undefined ? "—" : Number(v).toFixed(v >= 10 ? 0 : 1) + "%"; }
    function bytes(v: var): string { return v === null || v === undefined ? "—" : Sys.formatBytes(v); }

    Timer { id: askReset; interval: 4000; onTriggered: root.asking = "" }
    Process { running: true; command: ["sh", "-c", "echo $PPID"]; stdout: StdioCollector { onStreamFinished: root.shellPid = parseInt(text) || 0 } }
    Process { running: true; command: Proc.run(["nproc"]); stdout: StdioCollector { onStreamFinished: root.cores = parseInt(text) || 0 } }
    Process { id: killer; onExited: if (root.want && !sampler.running) sampler.running = true }
    Process {
        id: sampler
        command: Ps.sampleArgv(Paths.user, root.from.fdinfo ? Gpu.FD_SH : "")
        stdout: StdioCollector {
            onStreamFinished: {
                if (!root.want || root.asking !== "") return;
                const s = Ps.sample(text);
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
        running: root.want && root.asking === "" && root.menu === ""
        repeat: true; triggeredOnStart: true; interval: 3000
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
        StyledText { Layout.fillWidth: true; text: root.view.group ? I18n.tr("Ứng dụng của bạn") : I18n.tr("Tiến trình của bạn"); font.weight: Font.DemiBold }
        Chip {
            icon: "stacks"
            text: I18n.tr("Gom theo ứng dụng")
            selected: root.view.group
            onClicked: { root.menu = ""; root.asking = ""; Config.set("dashboard.perf.group", !root.view.group); }
        }
    }
    StyledText {
        Layout.fillWidth: true; Layout.bottomMargin: 4; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: I18n.tr("Làm mới mỗi 3 giây, bấm tên cột để xếp. CPU = phần trăm của cả máy (%1 luồng); RAM của một ứng dụng chỉ tính phần dùng chung một lần.").arg(root.cores || "?")
              + (root.missing !== "" ? "\n" + (root.missing === "percent" ? I18n.tr("Card này không cho số phần trăm GPU theo từng tiến trình.") : I18n.tr("Card này không cho số GPU theo từng tiến trình.")) : "")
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
        PerfColumn { text: "GPU"; by: "gpu"; sort: root.view.sort; visible: root.hasGpu; Layout.preferredWidth: 56 }
        PerfColumn { text: "VRAM"; by: "vram"; sort: root.view.sort; visible: root.hasVram; Layout.preferredWidth: 80 }
        Item { Layout.preferredWidth: stopWidth.implicitWidth; Layout.preferredHeight: 1 }
        Chip { id: stopWidth; visible: false; icon: "dangerous"; text: I18n.tr("Buộc dừng") }
    }
    Repeater {
        model: Ps.shown(root.rows, root.more ? 40 : 8)
        PerfRow { table: root }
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
