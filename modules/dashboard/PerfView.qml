import QtQuick
import QtQuick.Layouts
import Quickshell.Io
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/sysinfo.js" as Sys
import "../../lib/processes.js" as Ps

// CPU / GPU / RAM / VRAM / disk rings (the ones chosen in Settings) + their history + the user's busiest processes.
// `compact` = rings only.
ColumnLayout {
    id: root

    // Uses SysInfo only while shown and active; transitions are balanced (held flag).
    property bool active: true
    readonly property bool want: visible && active
    property int held: 0                  // SysInfo token (0 = not held)
    function syncHold(): void {
        if (want && !held) held = SysInfo.acquire(null, false);
        else if (!want && held) { SysInfo.release(held); held = 0; }
    }
    onWantChanged: syncHold()
    Component.onCompleted: syncHold()
    Component.onDestruction: if (held) SysInfo.release(held)

    property bool compact: false


    spacing: Theme.spacing.large

    // the sources shown (Settings → Bar → Performance tab; lib/sysinfo.js perfSources) and how each looks
    readonly property var sources: Sys.perfSources(Config.get("dashboard.perf.sources", undefined)).filter(id => (id !== "gpu" && id !== "vram") || !!SysInfo.gpu)
    // the wallpaper palette is often near-monochrome: rotate the hue of the primary colour so every
    // source keeps its own clearly different colour (rings, graph lines, legend)
    function hue(k) {
        const c = Qt.color(Theme.colors.m3primary);
        return Qt.hsla((Math.max(0, c.hslHue) + k * 0.2) % 1, Math.max(0.55, c.hslSaturation), c.hslLightness, 1);
    }
    readonly property var defs: ({
        cpu: { icon: "memory", color: root.hue(0), name: "CPU", value: SysInfo.cpu,
               sub: SysInfo.cpuTemp >= 0 ? "CPU · " + Math.round(SysInfo.cpuTemp) + "°C" : "CPU" },
        gpu: { icon: "videogame_asset", color: root.hue(1), name: "GPU", value: SysInfo.gpu?.usage ?? 0,
               sub: "GPU · " + Math.round(SysInfo.gpu?.temp ?? 0) + "°C" },
        ram: { icon: "memory_alt", color: root.hue(2), name: "RAM", value: SysInfo.mem.usage, sub: "RAM" },
        vram: { icon: "developer_board", color: root.hue(3), name: "VRAM",
                value: (SysInfo.gpu?.memTotal ?? 0) > 0 ? SysInfo.gpu.memUsed / SysInfo.gpu.memTotal : 0, sub: "VRAM" },
        disk: { icon: "hard_drive", color: root.hue(4), name: I18n.tr("Ổ đĩa /"), value: SysInfo.disk.usage, sub: I18n.tr("Ổ đĩa /") }
    })

    RowLayout {
        Layout.alignment: Qt.AlignHCenter
        spacing: Theme.spacing.extraLarge
        readonly property int ring: root.compact ? 92 : 130
        Repeater {
            model: root.compact ? root.sources.filter(id => id !== "disk") : root.sources
            CircularProgress {
                required property string modelData
                readonly property var d: root.defs[modelData]
                implicitWidth: parent.ring; implicitHeight: parent.ring
                color: d.color
                value: d.value; icon: d.icon; label: Math.round(d.value * 100) + "%"
                sublabel: d.sub
            }
        }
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
                        Rectangle { width: 10; height: 3; radius: 1.5; anchors.verticalCenter: parent.verticalCenter; color: root.defs[parent.modelData].color }
                        StyledText { text: root.defs[parent.modelData].name; size: "small"; color: Theme.colors.m3onSurfaceVariant }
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
                    for (const id of shown) {
                        const d = history[id] || [];
                        if (d.length < 2) continue;
                        ctx.strokeStyle = root.defs[id].color;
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
        Process { running: true; command: ["sh", "-c", "echo $PPID"]; stdout: StdioCollector { onStreamFinished: procs.shellPid = parseInt(text) || 0 } }
        property int cores: 0             // top's %CPU is of one core: shown as a share of the whole machine
        Process { running: true; command: ["nproc"]; stdout: StdioCollector { onStreamFinished: procs.cores = parseInt(text) || 0 } }
        Process { id: topProc; command: Ps.topArgv(Paths.user); stdout: StdioCollector { onStreamFinished: if (procs.asking === 0) procs.all = Ps.parse(text) } }
        // paused while a stop is being confirmed (a run already going is dropped too): the rows, sorted by
        // CPU, must not move under the second click
        Timer { running: procs.want && procs.asking === 0; repeat: true; triggeredOnStart: true; interval: 3000; onTriggered: if (!topProc.running) topProc.running = true }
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
            model: procs.all.slice(0, 8)
            StyledRect {
                id: prow
                required property var modelData
                readonly property bool asked: procs.asking === modelData.pid
                readonly property bool forced: !!procs.termed[modelData.pid]
                Layout.fillWidth: true
                implicitHeight: 40
                radius: Theme.rounding.small
                color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
                RowLayout {
                    anchors.fill: parent
                    anchors.leftMargin: Theme.padding.normal
                    anchors.rightMargin: Theme.padding.small
                    spacing: Theme.spacing.normal
                    StyledText { Layout.fillWidth: true; text: prow.modelData.name; elide: Text.ElideRight }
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
            }
        }
    }
}
