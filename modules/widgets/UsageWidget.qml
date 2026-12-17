import QtQuick
import QtQuick.Layouts
import QtQuick.Shapes
import qs.theme
import qs.services
import qs.components
import "../../lib/sysinfo.js" as Sys
import "../../lib/widgets.js" as W
import "../../lib/sparkline.js" as Sp

// Desktop "Tài nguyên" widget: cells arranged in rows (options.rows, e.g. [["cpu","vram","disk:/mnt/D"],["net"]]).
// Each cell draws as a ring, a bar or a number (its own look: options.looks, else `layout`);
// "net" is a down/up speed graph that takes the rest of its row. Holds SysInfo only while shown.
Item {
    id: root

    property var pal: Theme.colors      // WidgetBody passes the desktop palette

    property var rows: [["cpu", "gpu", "ram"]]
    property string layout: "rings"
    property var looks: ({})                 // cell id → rings | bars | text
    property string disk: "/"
    property string iface: "auto"
    property bool active: true

    property int held: 0                  // SysInfo token (0 = not held): only the cells shown are read
    readonly property bool want: visible && active
    readonly property var cells: rows.reduce((a, r) => a.concat(r), [])
    // (its value is a new object on every Config.set: the handler watches this — audit 10 R5#1/#2)
    readonly property string cellsKey: JSON.stringify(cells)
    onWantChanged: sync()
    onCellsKeyChanged: if (held) { SysInfo.release(held); held = 0; sync(); }
    Component.onCompleted: sync()
    Component.onDestruction: if (held) SysInfo.release(held)
    function sync(): void {
        if (want && !held) held = SysInfo.acquire(Sys.usageKeys(cells), true);
        else if (!want && held) { SysInfo.release(held); held = 0; }
    }

    function speed(b: real): string { return Sys.formatBytes(Math.round(b)) + "/s"; }
    readonly property var net: SysInfo.rate(iface)
    function diskItem(path: string): var {
        const dk = SysInfo.disks[path] ?? null;
        const lab = SysInfo.mountList.find(x => x.path === path)?.label ?? "";
        return { icon: "hard_drive", name: lab ? lab + " (" + path + ")" : path, v: dk?.usage ?? 0, text: dk ? Math.round(dk.usage * 100) + "%" : "—",
                 sub: dk ? Sys.formatBytes(dk.total - dk.used) + I18n.tr(" trống") : "", c: root.pal.m3primary };
    }
    function item(m: string): var {
        if (m.indexOf("disk:") === 0) return diskItem(m.slice(5));
        if (Sys.isHw(m)) {                    // 6.61.1: a hwmon sensor (temperature, fan, voltage)
            const r = Sys.resourceRead(m, SysInfo.readings);
            return { icon: r.icon, name: Sys.hwTitle(SysInfo.hwList, m), v: r.value ?? 0, text: r.text, sub: "", c: root.pal.m3primary };
        }
        switch (m) {
        case "cpu": return { icon: "memory", name: "CPU", v: SysInfo.cpu, text: Math.round(SysInfo.cpu * 100) + "%", sub: SysInfo.cpuTemp >= 0 ? Math.round(SysInfo.cpuTemp) + "°C" : "", c: root.pal.m3primary };
        case "gpu": return SysInfo.gpu ? { icon: "videogame_asset", name: "GPU", v: SysInfo.gpu.usage, text: Math.round(SysInfo.gpu.usage * 100) + "%", sub: Math.round(SysInfo.gpu.temp) + "°C", c: root.pal.m3tertiary } : null;
        case "ram": return { icon: "memory_alt", name: "RAM", v: SysInfo.mem.usage, text: Math.round(SysInfo.mem.usage * 100) + "%", sub: Sys.formatBytes(SysInfo.mem.used), c: root.pal.m3secondary };
        // 6.43: swap (none on the machine: no cell)
        case "swap": return SysInfo.mem.swapTotal > 0 ? { icon: "swap_horiz", name: "Swap", v: SysInfo.mem.swapUsage, text: Math.round(SysInfo.mem.swapUsage * 100) + "%", sub: Sys.formatBytes(SysInfo.mem.swapUsed), c: root.pal.m3secondary } : null;
        case "vram": return SysInfo.gpu && SysInfo.gpu.memTotal > 0 ? { icon: "developer_board", name: "VRAM", v: SysInfo.gpu.memUsed / SysInfo.gpu.memTotal,
            text: Math.round(SysInfo.gpu.memUsed / SysInfo.gpu.memTotal * 100) + "%", sub: Sys.formatBytes(SysInfo.gpu.memUsed * 1048576), c: root.pal.m3tertiary } : null;
        case "temp": return SysInfo.cpuTemp >= 0 ? { icon: "device_thermostat", name: I18n.tr("Nhiệt độ CPU"), v: Math.min(1, SysInfo.cpuTemp / 100), text: Math.round(SysInfo.cpuTemp) + "°C", sub: "", c: root.pal.m3primary } : null;
        case "gputemp": return SysInfo.gpu && SysInfo.gpu.temp >= 0 ? { icon: "thermostat", name: I18n.tr("Nhiệt độ GPU"), v: Math.min(1, SysInfo.gpu.temp / 100), text: Math.round(SysInfo.gpu.temp) + "°C", sub: "", c: root.pal.m3tertiary } : null;
        case "net": return { net: true };
        }
        return null;
    }

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 10
        spacing: 8
        Repeater {
            model: root.rows
            RowLayout {
                id: rowL
                required property var modelData
                readonly property var cells: modelData.map(m => ({ id: m, d: root.item(m) })).filter(c => c.d)
                // rings and the network graph share the spare height (a ring row more); a row of bars
                // or numbers keeps its own height (lib/widgets.js rowGrows)
                readonly property bool hasRing: cells.some(c => !c.d.net && W.rowGrows([c.id], { layout: root.layout, looks: root.looks }))
                readonly property bool hasNet: cells.some(c => c.d.net)
                readonly property bool grows: hasRing || hasNet
                readonly property real weight: hasRing ? 3 : 2.2
                Layout.fillWidth: true
                Layout.fillHeight: grows
                Layout.preferredHeight: grows ? weight * 40 : -1
                Layout.minimumHeight: grows ? weight * 20 : -1
                // a ring is as wide as its cell at most: a ring row taller than that only adds empty
                // space under the rings (the net graph or the bottom gets it instead)
                Layout.maximumHeight: hasRing && !hasNet ? Math.max(weight * 20, (width - spacing * Math.max(0, cells.length - 1)) / Math.max(1, cells.length) + 8) : Number.POSITIVE_INFINITY
                spacing: 12
                // the row's own ids (stable): a list built from the numbers was a new model every
                // refresh, and every cell was destroyed and built again
                Repeater {
                    model: rowL.modelData
                    Loader {
                        id: cellL
                        required property var modelData            // the cell's id
                        readonly property var d: root.item(modelData)
                        readonly property bool isNet: modelData === "net"
                        visible: d !== null                         // (a layout skips it: e.g. no GPU)
                        Layout.fillWidth: true
                        Layout.fillHeight: true
                        // the graph is wider than a ring
                        Layout.preferredWidth: isNet ? 3 : 1
                        readonly property string look: W.lookOf({ layout: root.layout, looks: root.looks }, modelData)
                        sourceComponent: isNet ? graphC : look === "bars" ? barC : look === "text" ? numC : look === "gauge" ? gaugeC : look === "table" ? tableC : look === "graph" ? lineC : ringC
                    }
                }
            }
        }
        // no network graph to take the spare height (rings stop at their size): it goes below the rows
        Item { Layout.fillHeight: true; visible: !root.rows.some(r => r.includes("net")) }
    }

    Component {
        id: ringC
        Item {
            readonly property var d: parent?.d ?? ({})
            CircularProgress {
                anchors.centerIn: parent
                width: Math.max(40, Math.min(parent.width, parent.height)); height: width
                thickness: Math.max(4, width * 0.07)
                animated: false     // refreshed every 2 s: an animation would redraw the desktop all the time
                value: Math.max(0, parent.d.v ?? 0); color: parent.d.c ?? root.pal.m3primary
                icon: parent.d.icon ?? ""; label: parent.d.text ?? ""
                sublabel: parent.d.name ?? ""; detail: parent.d.sub ?? ""   // own line: "CPU · 53°C" was cut off in the ring
            }
        }
    }
    Component {
        id: barC
        ColumnLayout {
            readonly property var d: parent?.d ?? ({})
            spacing: 4
            Item { Layout.fillHeight: true }
            RowLayout {
                Layout.fillWidth: true
                MaterialIcon { icon: parent.parent.d.icon ?? ""; color: parent.parent.d.c ?? root.pal.m3primary; font.pixelSize: 18 }
                StyledText { Layout.fillWidth: true; text: parent.parent.d.name ?? ""; size: "small"; elide: Text.ElideRight }
                StyledText { text: parent.parent.d.text ?? ""; font.weight: Font.Bold; size: "small" }
            }
            StyledRect {
                Layout.fillWidth: true
                implicitHeight: 8
                radius: 4
                color: root.pal.m3secondaryContainer
                StyledRect { width: parent.width * Math.min(1, Math.max(0, parent.parent.d.v ?? 0)); height: parent.height; radius: 4; color: parent.parent.d.c ?? root.pal.m3primary }
            }
            StyledText { visible: text !== ""; text: parent.d.sub ?? ""; size: "small"; color: root.pal.m3onSurfaceVariant }
            Item { Layout.fillHeight: true }
        }
    }
    Component {
        id: numC
        ColumnLayout {
            readonly property var d: parent?.d ?? ({})
            spacing: 0
            Item { Layout.fillHeight: true }
            StyledText { Layout.alignment: Qt.AlignHCenter; text: parent.d.text ?? ""; font.pixelSize: 30; font.weight: Font.Bold; color: parent.d.c ?? root.pal.m3primary }
            StyledText { Layout.alignment: Qt.AlignHCenter; text: parent.d.name ?? ""; size: "small"; color: root.pal.m3onSurfaceVariant }
            StyledText { Layout.alignment: Qt.AlignHCenter; visible: text !== ""; text: parent.d.sub ?? ""; size: "small"; color: root.pal.m3onSurfaceVariant }
            Item { Layout.fillHeight: true }
        }
    }
    // 6.117.1: a gauge — a 240° arc filled to the value, a needle, the number and name under its hub
    Component {
        id: gaugeC
        Item {
            id: gz
            readonly property var d: parent?.d ?? ({})
            readonly property real v: Math.max(0, Math.min(1, d.v ?? 0))
            readonly property color c: d.c ?? root.pal.m3primary
            // what it needs: the arc above the hub (r + half the stroke), the number and name under it
            // (to ~0.62 r + 18 px below the hub) — as big as the cell allows, centred in it
            readonly property real r: Math.max(18, Math.min((width / 2 - 2) / 1.07, (height - 20) / 1.69))
            readonly property real th: Math.max(4, r * 0.14)
            readonly property real cx: width / 2
            readonly property real cy: 1.07 * r + 2 + Math.max(0, (height - (1.69 * r + 20)) / 2)
            Shape {
                anchors.fill: parent
                preferredRendererType: Shape.CurveRenderer
                ShapePath {
                    strokeColor: Qt.alpha(gz.c, 0.18); strokeWidth: gz.th; fillColor: "transparent"; capStyle: ShapePath.RoundCap
                    PathAngleArc { centerX: gz.cx; centerY: gz.cy; radiusX: gz.r; radiusY: gz.r; startAngle: W.GAUGE.start; sweepAngle: W.GAUGE.sweep }
                }
                ShapePath {
                    strokeColor: gz.c; strokeWidth: gz.th; fillColor: "transparent"; capStyle: ShapePath.RoundCap
                    PathAngleArc { centerX: gz.cx; centerY: gz.cy; radiusX: gz.r; radiusY: gz.r; startAngle: W.GAUGE.start; sweepAngle: Math.max(0.01, W.gaugeAngle(gz.v) - W.GAUGE.start) }
                }
            }
            // the needle: from the hub towards the value
            Rectangle {
                x: gz.cx; y: gz.cy - height / 2
                width: gz.r * 0.72; height: Math.max(2, gz.th * 0.35); radius: height / 2
                color: root.pal.m3onSurface
                transformOrigin: Item.Left
                rotation: W.gaugeAngle(gz.v)
            }
            Rectangle { x: gz.cx - width / 2; y: gz.cy - height / 2; width: gz.th * 0.9; height: width; radius: width / 2; color: root.pal.m3onSurface }
            ColumnLayout {
                anchors.horizontalCenter: parent.horizontalCenter
                y: gz.cy + gz.r * 0.3
                spacing: 0
                StyledText { Layout.alignment: Qt.AlignHCenter; text: gz.d.text ?? ""; font.pixelSize: Math.max(12, gz.r * 0.32); font.weight: Font.Bold; color: gz.c }
                StyledText { Layout.alignment: Qt.AlignHCenter; text: gz.d.name ?? ""; size: "small"; color: root.pal.m3onSurfaceVariant; elide: Text.ElideRight; Layout.maximumWidth: gz.width }
            }
        }
    }
    // 6.117.2: a graph — the name and value over its last ~2 minutes (a sample each SysInfo refresh,
    // 60 kept; kept by the cell only while it shows, never saved)
    Component {
        id: lineC
        Item {
            id: lz
            readonly property var d: parent?.d ?? ({})
            property var hist: []
            Connections {
                target: SysInfo
                function onTickChanged() { if (lz.d && lz.d.v !== undefined) lz.hist = Sp.pushSample(lz.hist, lz.d.v * 100, 60); }
            }
            StyledRect { anchors.fill: parent; radius: Theme.rounding.normal; color: Qt.alpha(root.pal.m3onSurface, 0.05) }
            RowLayout {
                id: lzHead
                anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
                anchors.margins: 8
                spacing: 6
                MaterialIcon { icon: lz.d.icon ?? ""; font.pixelSize: 16; color: lz.d.c ?? root.pal.m3primary }
                StyledText { Layout.fillWidth: true; text: lz.d.name ?? ""; size: "small"; elide: Text.ElideRight }
                StyledText { text: lz.d.text ?? ""; size: "small"; font.weight: Font.Bold; color: lz.d.c ?? root.pal.m3primary }
            }
            Sparkline {
                anchors.left: parent.left; anchors.right: parent.right; anchors.bottom: parent.bottom; anchors.top: lzHead.bottom
                anchors.margins: 8
                series: lz.hist
                samples: 60
                color: lz.d.c ?? root.pal.m3primary
            }
        }
    }
    // 6.117.1: a table line — icon, name, the value, the detail; keeps its own height
    Component {
        id: tableC
        RowLayout {
            readonly property var d: parent?.d ?? ({})
            spacing: 8
            MaterialIcon { icon: parent.d.icon ?? ""; color: parent.d.c ?? root.pal.m3primary; font.pixelSize: 18 }
            StyledText { Layout.fillWidth: true; text: parent.d.name ?? ""; size: "small"; elide: Text.ElideRight }
            StyledText { visible: text !== ""; text: parent.d.sub ?? ""; size: "small"; color: root.pal.m3onSurfaceVariant }
            StyledText { text: parent.d.text ?? ""; font.weight: Font.Bold; size: "small"; color: parent.d.c ?? root.pal.m3primary }
        }
    }
    // Network: down (filled) and up (line) speed over the last ~2 minutes
    Component {
        id: graphC
        Item {
            id: g
            readonly property var hist: SysInfo.history(root.iface)
            readonly property real peak: Math.max(64 * 1024, ...hist.map(h => Math.max(h.rx, h.tx)))
            StyledRect {
                anchors.fill: parent
                radius: Theme.rounding.normal
                color: Qt.alpha(root.pal.m3onSurface, 0.05)
            }
            Canvas {
                id: cv
                anchors.fill: parent
                anchors.margins: 6
                anchors.topMargin: 26
                readonly property color down: root.pal.m3primary
                readonly property color up: root.pal.m3tertiary
                onWidthChanged: requestPaint()
                onHeightChanged: requestPaint()
                Connections { target: g; function onHistChanged() { cv.requestPaint(); } }
                onPaint: {
                    const ctx = getContext("2d");
                    ctx.reset();
                    const d = g.hist, n = 60;
                    if (d.length < 2) return;
                    const X = i => width - (d.length - 1 - i) / (n - 1) * width;
                    const Y = v => height - Math.min(1, v / g.peak) * height;
                    // download: filled area
                    ctx.beginPath();
                    ctx.moveTo(X(0), height);
                    for (let i = 0; i < d.length; i++) ctx.lineTo(X(i), Y(d[i].rx));
                    ctx.lineTo(X(d.length - 1), height);
                    ctx.closePath();
                    ctx.fillStyle = Qt.rgba(down.r, down.g, down.b, 0.25);
                    ctx.fill();
                    ctx.beginPath();
                    for (let i = 0; i < d.length; i++) i === 0 ? ctx.moveTo(X(i), Y(d[i].rx)) : ctx.lineTo(X(i), Y(d[i].rx));
                    ctx.strokeStyle = down; ctx.lineWidth = 2; ctx.stroke();
                    // upload: line
                    ctx.beginPath();
                    for (let i = 0; i < d.length; i++) i === 0 ? ctx.moveTo(X(i), Y(d[i].tx)) : ctx.lineTo(X(i), Y(d[i].tx));
                    ctx.strokeStyle = up; ctx.lineWidth = 1.5; ctx.stroke();
                }
            }
            RowLayout {
                anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
                anchors.margins: 8
                spacing: 10
                MaterialIcon { icon: "swap_vert"; font.pixelSize: 16; color: root.pal.m3primary }
                StyledText { text: "↓ " + root.speed(root.net.rx); size: "small"; font.weight: Font.Bold; color: root.pal.m3primary }
                StyledText { text: "↑ " + root.speed(root.net.tx); size: "small"; font.weight: Font.Bold; color: root.pal.m3tertiary }
                Item { Layout.fillWidth: true }
                StyledText { text: root.iface === "auto" ? I18n.tr("Mạng") : root.iface; size: "small"; color: root.pal.m3onSurfaceVariant; elide: Text.ElideRight }
            }
        }
    }
}
