import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import "../widgets"
import "../../lib/sysinfo.js" as Sys
import "../../lib/widgets.js" as W

ColumnLayout {
    id: root

    property bool active: true
    readonly property bool want: visible && active
    property int held: 0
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
    readonly property string cellsKey: JSON.stringify(cells)
    readonly property var sources: root.cells.filter(id => id !== "net" && ((id !== "gpu" && id !== "vram" && id !== "gputemp") || !!SysInfo.gpu)
                                                      && (!Sys.isHw(id) || Sys.hwKind(id) === "temp"))
    function hue(k) {
        const c = Qt.color(Theme.colors.m3primary);
        return Qt.hsla((Math.max(0, c.hslHue) + k * 0.618034) % 1, Math.max(0.55, c.hslSaturation), c.hslLightness, 1);
    }
    function nameOf(id: string): string {
        if (id.indexOf("disk:") === 0) { const m = SysInfo.mountList.find(x => x.path === id.slice(5)); return I18n.tr("Ổ") + " " + (m?.label || id.slice(5)); }
        if (Sys.isHw(id)) return Sys.hwTitle(SysInfo.hwList, id);
        return ({ cpu: "CPU", temp: I18n.tr("Nhiệt độ CPU"), gpu: "GPU", gputemp: I18n.tr("Nhiệt độ GPU"), vram: "VRAM", ram: "RAM", swap: "Swap" })[id] ?? id;
    }

    UsageWidget {
        Layout.fillWidth: true
        Layout.preferredHeight: root.rows.reduce((h, r) => h + (r.some(c => c !== "net" && W.lookOf(root.opts, c) === "rings") ? (root.compact ? 110 : 150)
                                                              : r.includes("net") ? 100 : 64), 0) + 20
        rows: root.rows
        layout: root.opts.layout
        looks: root.opts.looks
        iface: root.opts.iface
        active: root.want
    }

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
        PerfChart {
            visible: root.sources.length > 0
            Layout.fillWidth: true
            sources: root.sources
            hue: root.hue
            nameOf: root.nameOf
        }
    }

    PerfProcs {
        visible: !root.compact
        Layout.fillWidth: true
        want: root.want && !root.compact
    }
}
