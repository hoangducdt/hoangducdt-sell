import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/sysinfo.js" as Sys

// CPU / GPU / RAM / disk rings + CPU history sparkline. `compact` = rings only.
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
}
