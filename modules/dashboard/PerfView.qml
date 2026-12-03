import QtQuick
import QtQuick.Layouts
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../../lib/sysinfo.js" as Sys
import "../../lib/processes.js" as Ps

// CPU / GPU / RAM / disk rings + CPU history sparkline + the user's busiest processes.
// `compact` = rings only.
ColumnLayout {
    id: root

    // Uses SysInfo only while shown and active; transitions are balanced (held flag).
    property bool active: true
    readonly property bool want: visible && active
    property int held: 0                  // SysInfo token (0 = not held)
    function syncHold(): void {
        if (want && !held) held = SysInfo.acquire(null);
        else if (!want && held) { SysInfo.release(held); held = 0; }
    }
    onWantChanged: syncHold()
    Component.onCompleted: syncHold()
    Component.onDestruction: if (held) SysInfo.release(held)

    property bool compact: false


    spacing: Theme.spacing.large

    RowLayout {
        Layout.alignment: Qt.AlignHCenter
        spacing: Theme.spacing.extraLarge
        readonly property int ring: root.compact ? 92 : 130

        CircularProgress {
            implicitWidth: parent.ring; implicitHeight: parent.ring
            value: SysInfo.cpu; icon: "memory"; label: Math.round(SysInfo.cpu * 100) + "%"
            sublabel: SysInfo.cpuTemp >= 0 ? "CPU · " + Math.round(SysInfo.cpuTemp) + "°C" : "CPU"
        }
        CircularProgress {
            visible: !!SysInfo.gpu
            implicitWidth: parent.ring; implicitHeight: parent.ring
            color: Theme.colors.m3tertiary
            value: SysInfo.gpu?.usage ?? 0; icon: "videogame_asset"; label: Math.round((SysInfo.gpu?.usage ?? 0) * 100) + "%"
            sublabel: "GPU · " + Math.round(SysInfo.gpu?.temp ?? 0) + "°C"
        }
        CircularProgress {
            implicitWidth: parent.ring; implicitHeight: parent.ring
            color: Theme.colors.m3secondary
            value: SysInfo.mem.usage; icon: "memory_alt"; label: Math.round(SysInfo.mem.usage * 100) + "%"
            sublabel: "RAM"
        }
        CircularProgress {
            visible: !root.compact
            implicitWidth: parent.ring; implicitHeight: parent.ring
            color: Theme.colors.m3error
            value: SysInfo.disk.usage; icon: "hard_drive"; label: Math.round(SysInfo.disk.usage * 100) + "%"
            sublabel: I18n.tr("Ổ đĩa /")
        }
    }

    // Details + sparkline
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
            Layout.fillWidth: true
            Layout.preferredHeight: 90
            radius: Theme.rounding.normal
            color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
            Canvas {
                id: spark
                anchors.fill: parent
                anchors.margins: Theme.padding.normal
                readonly property var history: SysInfo.cpuHistory
                readonly property color line: Theme.colors.m3primary
                onHistoryChanged: requestPaint()
                onPaint: {
                    const ctx = getContext("2d");
                    ctx.reset();
                    const d = history;
                    if (d.length < 2) return;
                    ctx.strokeStyle = line;
                    ctx.lineWidth = 2;
                    ctx.beginPath();
                    for (let i = 0; i < d.length; i++) {
                        const x = i / 59 * width, y = height - d[i] * height;
                        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
                    }
                    ctx.stroke();
                }
            }
            StyledText { anchors.top: parent.top; anchors.left: parent.left; anchors.margins: 6; text: I18n.tr("CPU 2 phút qua"); size: "small"; color: Theme.colors.m3onSurfaceVariant }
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
        Process { id: topProc; command: Ps.topArgv(Paths.user); stdout: StdioCollector { onStreamFinished: if (procs.asking === 0) procs.all = Ps.parse(text) } }
        // paused while a stop is being confirmed (a run already going is dropped too): the rows, sorted by
        // CPU, must not move under the second click
        Timer { running: procs.want && procs.asking === 0; repeat: true; triggeredOnStart: true; interval: 3000; onTriggered: if (!topProc.running) topProc.running = true }
        Process { id: killer; onExited: if (procs.want && !topProc.running) topProc.running = true }

        StyledText { text: I18n.tr("Tiến trình của bạn"); font.weight: Font.DemiBold; Layout.bottomMargin: 4 }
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
                    StyledText { text: prow.modelData.pid; size: "small"; color: Theme.colors.m3outline; font.family: Theme.monoFamily }
                    StyledText { Layout.preferredWidth: 56; horizontalAlignment: Text.AlignRight; text: prow.modelData.cpu.toFixed(1) + "%"; font.family: Theme.monoFamily }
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
