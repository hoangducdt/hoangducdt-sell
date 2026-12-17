import QtQuick
import QtQuick.Layouts
import Quickshell.Io
import qs.config
import qs.theme
import qs.services
import qs.components
import "../widgets"
import "../../lib/sysinfo.js" as Sys
import "../../lib/widgets.js" as W
import "../../lib/processes.js" as Ps
import "../../lib/proc.js" as Proc

// The resources chosen in Settings (Thanh trạng thái → Bảng điều khiển · Hiệu năng: the desktop
// "Tài nguyên" widget's options and drawing — rows of cells, rings / bars / numbers, any disk, network)
// + their history + the user's busiest processes. `compact` = the first row only.
ColumnLayout {
    id: root

    // Uses SysInfo only while shown and active; transitions are balanced (held flag).
    property bool active: true
    readonly property bool want: visible && active
    property int held: 0                  // SysInfo token (0 = not held)
    function syncHold(): void {
        if (want && !held) held = SysInfo.acquire(root.cells.concat(["cpu", "ram", "gpu", "disk:/"]), false);
        else if (!want && held) { SysInfo.release(held); held = 0; }
    }
    onWantChanged: syncHold()
    onCellsKeyChanged: if (held) { SysInfo.release(held); held = 0; syncHold(); }
    Component.onCompleted: syncHold()
    Component.onDestruction: if (held) SysInfo.release(held)

    property bool compact: false


    spacing: Theme.spacing.large

    readonly property var opts: Sys.perfOptions(Config.get("dashboard.perf", ({})))
    readonly property var rows: root.compact ? root.opts.rows.slice(0, 1) : root.opts.rows
    readonly property var cells: root.rows.reduce((a, r) => a.concat(r), [])
    // (its value is a new object on every Config.set: the handler watches this — audit 10 R5#1/#2)
    readonly property string cellsKey: JSON.stringify(cells)
    // the graph: one line per cell with a 0..1 value (not the network, it has its own graph)
    // (a fan / voltage sensor has no 0..1 value: no line)
    readonly property var sources: root.cells.filter(id => id !== "net" && ((id !== "gpu" && id !== "vram" && id !== "gputemp") || !!SysInfo.gpu)
                                                      && (!Sys.isHw(id) || Sys.hwKind(id) === "temp"))
    // the wallpaper palette is often near-monochrome: rotate the hue of the primary colour so every
    // source keeps its own clearly different colour (graph lines, legend)
    function hue(k) {
        const c = Qt.color(Theme.colors.m3primary);
        // (golden-ratio steps: any number of lines stay apart — 0.2 steps repeated from the 6th)
        return Qt.hsla((Math.max(0, c.hslHue) + k * 0.618034) % 1, Math.max(0.55, c.hslSaturation), c.hslLightness, 1);
    }
    function nameOf(id: string): string {
        if (id.indexOf("disk:") === 0) { const m = SysInfo.mountList.find(x => x.path === id.slice(5)); return I18n.tr("Ổ") + " " + (m?.label || id.slice(5)); }
        if (Sys.isHw(id)) return Sys.hwTitle(SysInfo.hwList, id);          // 6.61.1: a hwmon sensor
        return ({ cpu: "CPU", temp: I18n.tr("Nhiệt độ CPU"), gpu: "GPU", gputemp: I18n.tr("Nhiệt độ GPU"), vram: "VRAM", ram: "RAM", swap: "Swap" })[id] ?? id;
    }

    UsageWidget {
        Layout.fillWidth: true
        // as the widget shares its height: a ring row needs more than a bar / number row
        Layout.preferredHeight: root.rows.reduce((h, r) => h + (r.some(c => c !== "net" && W.lookOf(root.opts, c) === "rings") ? (root.compact ? 110 : 150)
                                                              : r.includes("net") ? 100 : 64), 0) + 20
        rows: root.rows
        layout: root.opts.layout
        looks: root.opts.looks
        iface: root.opts.iface
        active: root.want
    }

    // Details + the history of every shown source (one line each, its ring's colour)
    RowLayout {
        visible: !root.compact
        Layout.fillWidth: true
        spacing: Theme.spacing.large

        ColumnLayout {
            spacing: 4
            StyledText { text: "RAM: " + Sys.formatBytes(SysInfo.mem.used) + " / " + Sys.formatBytes(SysInfo.mem.total) }
            StyledText { visible: !!SysInfo.gpu; text: (SysInfo.gpu?.name ?? "") + ": " + Math.round(SysInfo.gpu?.memUsed ?? 0) + " / " + Math.round(SysInfo.gpu?.memTotal ?? 0) + " MiB" }
            StyledText { text: I18n.tr("Ổ đĩa: ") + Sys.formatBytes(SysInfo.disk.used) + " / " + Sys.formatBytes(SysInfo.disk.total) }
        }
        StyledRect {
            visible: root.sources.length > 0
            Layout.fillWidth: true
            Layout.preferredHeight: 110
            radius: Theme.rounding.normal
            color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
            RowLayout {
                id: legend
                anchors.top: parent.top; anchors.left: parent.left; anchors.right: parent.right; anchors.margins: 6
                spacing: Theme.spacing.normal
                StyledText { Layout.fillWidth: true; text: I18n.tr("2 phút qua"); size: "small"; color: Theme.colors.m3onSurfaceVariant }
                Repeater {
                    model: root.sources
                    Row {
                        required property string modelData
                        spacing: 4
                        required property int index
                        Rectangle { width: 10; height: 3; radius: 1.5; anchors.verticalCenter: parent.verticalCenter; color: root.hue(parent.index) }
                        StyledText { text: root.nameOf(parent.modelData); size: "small"; color: Theme.colors.m3onSurfaceVariant }
                    }
                }
            }
            Canvas {
                id: spark
                anchors.fill: parent
                anchors.margins: Theme.padding.normal
                anchors.topMargin: legend.height + 10
                readonly property var history: SysInfo.perfHistory
                readonly property var shown: root.sources
                onHistoryChanged: requestPaint()
                onShownChanged: requestPaint()
                onPaint: {
                    const ctx = getContext("2d");
                    ctx.reset();
                    ctx.lineWidth = 2;
                    ctx.lineJoin = "round";
                    for (let k = 0; k < shown.length; k++) {
                        const d = history[shown[k]] || [];
                        if (d.length < 2) continue;
                        ctx.strokeStyle = root.hue(k);
                        ctx.beginPath();
                        for (let i = 0; i < d.length; i++) {
                            const x = (i + 60 - d.length) / 59 * width, y = height - d[i] * (height - 2) - 1;
                            i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
                        }
                        ctx.stroke();
                    }
                }
            }
        }
    }

    // The user's busiest processes (lib/processes.js): top runs only while this list is on screen.
    // Stopping one asks first (a second click); a process that ignored SIGTERM gets SIGKILL next time.
    ColumnLayout {
        id: procs
        visible: !root.compact
        Layout.fillWidth: true
        spacing: 2
        readonly property bool want: root.want && !root.compact
        property var all: []
        property int shellPid: 0
        property int asking: 0            // the PID asked about once
        property var termed: ({})         // PID → sent SIGTERM already
        function stop(p: var): void {
            if (asking !== p.pid) { asking = p.pid; askReset.restart(); return; }
            asking = 0;
            const argv = Ps.killArgv(p.pid, !!termed[p.pid], all, shellPid);
            if (!argv) return;
            killer.command = argv;
            killer.running = true;
            const t = Object.assign({}, termed); t[p.pid] = true; termed = t;
        }
        Timer { id: askReset; interval: 4000; onTriggered: procs.asking = 0 }
        // 6.64: a row's right-click actions — pause / resume (SIGSTOP / SIGCONT), lower its priority (renice)
        property int menuPid: 0
        function run(argv: var): void {
            if (!argv || killer.running) return;
            killer.command = argv;
            killer.running = true;
        }
        Process { running: true; command: ["sh", "-c", "echo $PPID"]; stdout: StdioCollector { onStreamFinished: procs.shellPid = parseInt(text) || 0 } }
        property int cores: 0             // top's %CPU is of one core: shown as a share of the whole machine
        Process { running: true; command: Proc.run(["nproc"]); stdout: StdioCollector { onStreamFinished: procs.cores = parseInt(text) || 0 } }
        Process { id: topProc; command: Proc.run(Ps.topArgv(Paths.user)); stdout: StdioCollector { onStreamFinished: if (procs.asking === 0) procs.all = Ps.parse(text) } }
        // paused while a stop is being confirmed (a run already going is dropped too): the rows, sorted by
        // CPU, must not move under the second click
        Timer { running: procs.want && procs.asking === 0 && procs.menuPid === 0; repeat: true; triggeredOnStart: true; interval: 3000; onTriggered: if (!topProc.running) topProc.running = true }
        Process { id: killer; onExited: if (procs.want && !topProc.running) topProc.running = true }

        StyledText { text: I18n.tr("Tiến trình của bạn"); font.weight: Font.DemiBold }
        StyledText {
            Layout.fillWidth: true; Layout.bottomMargin: 4; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
            text: I18n.tr("Xếp theo CPU, làm mới mỗi 3 giây. CPU = phần trăm của cả máy (%1 luồng); RAM = bộ nhớ thật tiến trình đang chiếm.").arg(procs.cores || "?")
        }
        // column titles, aligned with the rows below
        RowLayout {
            Layout.fillWidth: true
            Layout.leftMargin: Theme.padding.normal
            Layout.rightMargin: Theme.padding.small
            spacing: Theme.spacing.normal
            StyledText { Layout.fillWidth: true; text: I18n.tr("Tên"); size: "small"; color: Theme.colors.m3outline }
            StyledText { Layout.preferredWidth: 64; horizontalAlignment: Text.AlignRight; text: "PID"; size: "small"; color: Theme.colors.m3outline }
            StyledText { Layout.preferredWidth: 56; horizontalAlignment: Text.AlignRight; text: "CPU"; size: "small"; color: Theme.colors.m3outline }
            StyledText { Layout.preferredWidth: 80; horizontalAlignment: Text.AlignRight; text: "RAM"; size: "small"; color: Theme.colors.m3outline }
            Item { Layout.preferredWidth: stopW.implicitWidth; Layout.preferredHeight: 1 }
            Chip { id: stopW; visible: false; icon: "close"; text: I18n.tr("Dừng") }
        }
        Repeater {
            model: Ps.shown(procs.all, 8)          // 6.64: + the paused ones
            StyledRect {
                id: prow
                required property var modelData
                readonly property bool asked: procs.asking === modelData.pid
                readonly property bool forced: !!procs.termed[modelData.pid]
                readonly property bool menu: procs.menuPid === modelData.pid
                readonly property bool paused: modelData.state === "T"
                Layout.fillWidth: true
                implicitHeight: 40 + (menu ? 40 : 0)
                radius: Theme.rounding.small
                color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
                // 6.64: right click — this row's actions below it
                MouseArea {
                    anchors.fill: parent
                    acceptedButtons: Qt.RightButton
                    onClicked: procs.menuPid = prow.menu || Ps.protectedProc(prow.modelData) || prow.modelData.pid === procs.shellPid ? 0 : prow.modelData.pid
                }
                RowLayout {
                    anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
                    height: 40
                    anchors.leftMargin: Theme.padding.normal
                    anchors.rightMargin: Theme.padding.small
                    spacing: Theme.spacing.normal
                    StyledText {
                        Layout.fillWidth: true; elide: Text.ElideRight
                        text: prow.modelData.name + (prow.paused ? "  · " + I18n.tr("đã tạm dừng") : "")
                        color: prow.paused ? Theme.colors.m3tertiary : Theme.colors.m3onSurface
                    }
                    StyledText { Layout.preferredWidth: 64; horizontalAlignment: Text.AlignRight; text: prow.modelData.pid; size: "small"; color: Theme.colors.m3outline; font.family: Theme.monoFamily }
                    StyledText { Layout.preferredWidth: 56; horizontalAlignment: Text.AlignRight; text: Sys.cpuShare(prow.modelData.cpu, procs.cores).toFixed(1) + "%"; font.family: Theme.monoFamily }
                    StyledText { Layout.preferredWidth: 80; horizontalAlignment: Text.AlignRight; text: Sys.formatBytes(prow.modelData.mem); color: Theme.colors.m3onSurfaceVariant; font.family: Theme.monoFamily }
                    Chip {
                        // hidden but keeping its room: the columns stay aligned
                        readonly property bool can: !Ps.protectedProc(prow.modelData) && prow.modelData.pid !== procs.shellPid
                        opacity: can ? 1 : 0
                        enabled: can
                        icon: prow.forced ? "dangerous" : "close"
                        text: prow.asked ? (prow.forced ? I18n.tr("Bấm lần nữa để buộc dừng") : I18n.tr("Bấm lần nữa để dừng")) : (prow.forced ? I18n.tr("Buộc dừng") : I18n.tr("Dừng"))
                        selected: prow.asked
                        onClicked: procs.stop(prow.modelData)
                    }
                }
                Flow {
                    visible: prow.menu
                    anchors.left: parent.left; anchors.right: parent.right; anchors.bottom: parent.bottom
                    anchors.leftMargin: Theme.padding.normal; anchors.bottomMargin: 4
                    height: 34
                    spacing: 4
                    Chip {
                        icon: prow.paused ? "play_arrow" : "pause"
                        text: prow.paused ? I18n.tr("Tiếp tục") : I18n.tr("Tạm dừng")
                        onClicked: { procs.run(Ps.signalArgv(prow.modelData.pid, prow.paused ? "CONT" : "STOP", procs.all, procs.shellPid)); procs.menuPid = 0; }
                    }
                    StyledText { text: I18n.tr("Ưu tiên (nice):"); size: "small"; color: Theme.colors.m3onSurfaceVariant; height: 32; verticalAlignment: Text.AlignVCenter; leftPadding: 8 }
                    Repeater {
                        model: Ps.niceChoices(prow.modelData.nice)
                        Chip {
                            required property int modelData
                            text: String(modelData)
                            selected: modelData === prow.modelData.nice
                            onClicked: { procs.run(Ps.reniceArgv(prow.modelData.pid, modelData, procs.all, procs.shellPid)); procs.menuPid = 0; }
                        }
                    }
                }
            }
        }
    }
}
