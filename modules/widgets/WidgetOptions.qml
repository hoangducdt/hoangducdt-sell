import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import qs.config
import qs.theme
import qs.services
import qs.components
import "../settings"
import "../../lib/widgets.js" as W
import "../../lib/sysinfo.js" as Sys

// The options of one desktop widget (its type's schema: toggles, choices / style pictures,
// sliders, text, the resource widget's rows, network cards…). Shared by the desktop widget
// editor and the lock screen's: the host applies the changes.
ColumnLayout {
    id: win
    property var sel: null                  // { id, type, options, opacity }
    readonly property var selType: Widgets.types[sel?.type] ?? null
    signal optionSet(string key, var value)
    signal opacitySet(real value)
    signal rowsSet(var rows)
    property string rowSel: ""              // cell picked in the rows arranger
    onSelChanged: if (!sel || (rowSel && !W.usageRows(sel.options).some(r => r.indexOf(rowSel) >= 0))) rowSel = ""
    // network cards / disks for the resource widget: SysInfo runs while its options show
    property int sysHeld: 0               // SysInfo token (0 = not held)
    readonly property bool wantSys: visible && sel?.type === "usage"
    onWantSysChanged: {
        if (wantSys && !sysHeld) sysHeld = SysInfo.acquire(null, false);
        else if (!wantSys && sysHeld) { SysInfo.release(sysHeld); sysHeld = 0; }
    }
    Component.onDestruction: if (sysHeld) SysInfo.release(sysHeld)
    function choicesOf(s: var): var {
        if (s.source === "ifaces") return [{ value: "auto", label: I18n.tr("Tự động") }].concat(SysInfo.ifaces.map(i => ({ value: i, label: i })));
        return s.choices ?? [];
    }
    spacing: Theme.spacing.normal

    OptLabel { text: I18n.tr("Độ đục") }
    ValueSlider { from: 0.2; to: 1; stepSize: 0.05; decimals: 2; value: win.sel?.opacity ?? 1; onMoved: v => win.opacitySet(Math.round(v * 100) / 100) }

    Repeater {
        model: win.selType?.schema ?? []
        ColumnLayout {
            id: so
            required property var modelData
            readonly property var cur: win.sel ? W.opt(win.sel, modelData.key) : undefined
            Layout.fillWidth: true
            spacing: 6

            // toggle: label + switch on one line
            RowLayout {
                visible: so.modelData.kind === "toggle"
                Layout.fillWidth: true
                StyledText { Layout.fillWidth: true; text: I18n.tr(so.modelData.label) }
                StyledSwitch { checked: so.cur === true; onToggled: win.optionSet(so.modelData.key, checked) }
            }
            OptLabel { visible: so.modelData.kind !== "toggle"; text: I18n.tr(so.modelData.label) }
            // rows: drag a chip into a row / between chips / onto "new row"; click one for its look
            ColumnLayout {
                id: arr
                visible: so.modelData.kind === "rows"
                Layout.fillWidth: true
                spacing: 6
                readonly property var rows: so.modelData.kind === "rows" && win.sel ? W.usageRows(win.sel.options) : []
                readonly property var labels: { const o = {}; for (const c of so.modelData.choices ?? []) o[c.value] = I18n.tr(c.label); return o; }
                function label(id: string): string {
                    if (id.indexOf("disk:") === 0) {
                        const m = SysInfo.mountList.find(x => x.path === id.slice(5));
                        return I18n.tr("Ổ") + " " + (m?.label || id.slice(5));
                    }
                    return labels[id] ?? id;
                }
                // every metric once; disks as many as there are (each a separate cell)
                readonly property var freeDisks: SysInfo.mountList.filter(m => !rows.some(r => r.indexOf("disk:" + m.path) >= 0))
                readonly property var unused: (so.modelData.choices ?? []).filter(c => c.value === "disk" ? freeDisks.length > 0 : !rows.some(r => r.indexOf(c.value) >= 0))
                // drop a chip at a point (in arr coordinates)
                function drop(id: string, p: point): void {
                    for (let i = 0; i < rowsRep.count; i++) {
                        const box = rowsRep.itemAt(i);
                        const q = box.mapFromItem(arr, p.x, p.y);
                        if (q.y < 0 || q.y > box.height) continue;
                        // index: chips of this row whose centre lies before the point
                        let at = 0;
                        for (const ch of box.chips) { const c = ch.mapToItem(box, ch.width / 2, ch.height / 2); if (c.x < q.x && c.y < q.y + ch.height / 2 || c.y < q.y - ch.height / 2) at++; }
                        win.rowsSet(W.moveCell(arr.rows, id, i, at));
                        return;
                    }
                    const nb = newRow.mapFromItem(arr, p.x, p.y);
                    if (nb.y >= -8 && nb.y <= newRow.height + 8) win.rowsSet(W.moveCell(arr.rows, id, arr.rows.length, 0));
                }
                Repeater {
                    id: rowsRep
                    model: arr.rows
                    StyledRect {
                        id: rowBox
                        required property var modelData
                        required property int index
                        readonly property var chips: { const out = []; for (let i = 0; i < chipRep.count; i++) if (chipRep.itemAt(i)) out.push(chipRep.itemAt(i)); return out; }
                        Layout.fillWidth: true
                        implicitHeight: rowFlow.implicitHeight + 26
                        radius: Theme.rounding.normal
                        color: Qt.alpha(Theme.colors.m3onSurface, 0.05)
                        border.width: 1
                        border.color: Qt.alpha(Theme.colors.m3onSurface, 0.1)
                        StyledText { x: 8; y: 4; text: I18n.tr("Hàng ") + (rowBox.index + 1); font.pixelSize: 10; color: Theme.colors.m3outline }
                        Flow {
                            id: rowFlow
                            anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
                            anchors.margins: 8; anchors.topMargin: 18
                            spacing: 6
                            Repeater {
                                id: chipRep
                                model: rowBox.modelData
                                Chip {
                                    id: chip
                                    required property string modelData
                                    text: arr.label(modelData)
                                    icon: "drag_indicator"
                                    selected: win.rowSel === modelData
                                    onClicked: win.rowSel = win.rowSel === modelData ? "" : modelData
                                    z: drag.active ? 10 : 0
                                    opacity: drag.active ? 0.85 : 1
                                    transform: Translate { x: drag.active ? drag.translation.x : 0; y: drag.active ? drag.translation.y : 0 }
                                    DragHandler {
                                        id: drag
                                        target: null
                                        onActiveChanged: if (!active) arr.drop(chip.modelData, chip.mapToItem(arr, chip.width / 2 + translation.x, chip.height / 2 + translation.y))
                                    }
                                }
                            }
                        }
                    }
                }
                // drop here for a new row
                StyledRect {
                    id: newRow
                    Layout.fillWidth: true
                    implicitHeight: 30
                    radius: Theme.rounding.normal
                    color: "transparent"
                    border.width: 1
                    border.color: Qt.alpha(Theme.colors.m3onSurface, 0.18)
                    StyledText { anchors.centerIn: parent; text: I18n.tr("Kéo vào đây để tạo hàng mới"); size: "small"; color: Theme.colors.m3outline }
                }
                // the selected cell: its own look, its disk, remove
                ColumnLayout {
                    visible: win.rowSel !== "" && arr.rows.some(r => r.indexOf(win.rowSel) >= 0)
                    Layout.fillWidth: true
                    spacing: 6
                    RowLayout {
                        StyledText { text: arr.label(win.rowSel); font.weight: Font.DemiBold; Layout.fillWidth: true }
                        IconButton { icon: "delete"; padding: 4; onClicked: { win.rowsSet(W.toggleMetric(arr.rows, win.rowSel)); win.rowSel = ""; } }
                    }
                    Flow {
                        visible: win.rowSel !== "net"
                        Layout.fillWidth: true
                        spacing: 6
                        Repeater {
                            model: [{ v: "rings", t: I18n.tr("Vòng"), i: "donut_large" }, { v: "bars", t: I18n.tr("Thanh"), i: "bar_chart" }, { v: "text", t: I18n.tr("Số"), i: "tag" }]
                            Chip {
                                required property var modelData
                                text: modelData.t; icon: modelData.i
                                selected: W.lookOf(win.sel?.options ?? {}, win.rowSel) === modelData.v
                                onClicked: {
                                    const l = Object.assign({}, W.opt(win.sel, "looks") ?? {});
                                    l[win.rowSel] = modelData.v;
                                    win.optionSet("looks", l);
                                }
                            }
                        }
                    }
                    // a disk cell: which drive
                    StyledCombo {
                        visible: win.rowSel.indexOf("disk:") === 0
                        Layout.fillWidth: true
                        model: SysInfo.mountList.map(m => (m.label ? m.label + " — " : "") + m.path)
                        currentIndex: SysInfo.mountList.findIndex(m => "disk:" + m.path === win.rowSel)
                        onActivated: i => {
                            const next = "disk:" + SysInfo.mountList[i].path;
                            win.rowsSet(W.setCell(arr.rows, win.rowSel, next));
                            win.rowSel = next;
                        }
                    }
                }
                Flow {
                    visible: arr.unused.length > 0
                    Layout.fillWidth: true
                    spacing: 6
                    StyledText { text: I18n.tr("Thêm:"); size: "small"; color: Theme.colors.m3onSurfaceVariant; height: 32; verticalAlignment: Text.AlignVCenter }
                    Repeater {
                        model: arr.unused
                        Chip {
                            required property var modelData
                            text: I18n.tr(modelData.label)
                            icon: "add"
                            onClicked: win.rowsSet(W.toggleMetric(arr.rows, modelData.value === "disk" ? "disk:" + arr.freeDisks[0].path : modelData.value))
                        }
                    }
                }
            }
            // choice / multi: chips
            Flow {
                visible: so.modelData.kind === "choice" || so.modelData.kind === "multi"
                Layout.fillWidth: true
                spacing: 6
                // a style with a picture (clock / visualiser): tiles instead of chips
                readonly property bool pictured: so.modelData.key === "style" && ["clock", "visualiser"].includes(win.sel?.type ?? "")
                Repeater {
                    model: parent.pictured ? win.choicesOf(so.modelData) : []
                    StyleSwatch {
                        required property var modelData
                        type: win.sel?.type ?? ""
                        value: modelData.value
                        label: I18n.tr(modelData.label)
                        selected: so.cur === modelData.value
                        onClicked: { Sounds.play("tick"); win.optionSet(so.modelData.key, modelData.value); }
                    }
                }
                Repeater {
                    model: (so.modelData.kind === "choice" || so.modelData.kind === "multi") && !parent.pictured ? win.choicesOf(so.modelData) : []
                    Chip {
                        required property var modelData
                        text: I18n.tr(modelData.label)
                        selected: so.modelData.kind === "multi" ? (so.cur ?? []).includes(modelData.value) : so.cur === modelData.value
                        icon: so.modelData.kind === "multi" && selected ? "check" : ""
                        onClicked: {
                            Sounds.play("tick");
                            if (so.modelData.kind === "multi")
                                win.optionSet(so.modelData.key, W.toggleMulti(so.cur, modelData.value, so.modelData.choices.map(c => c.value)));
                            else
                                win.optionSet(so.modelData.key, modelData.value);
                        }
                    }
                }
            }
            TextBox {
                visible: so.modelData.kind === "text"
                Layout.fillWidth: true
                text: so.modelData.kind === "text" ? String(so.cur ?? "") : ""
                onCommitted: t => {
                    const v = so.modelData.key === "path" || so.modelData.key === "disk" ? t.trim().replace(/^~(?=\/|$)/, Paths.home) : t;
                    if (v !== so.cur) win.optionSet(so.modelData.key, v);
                }
            }
            ValueSlider {
                visible: so.modelData.kind === "slider"
                from: so.modelData.from ?? 0; to: so.modelData.to ?? 100; stepSize: so.modelData.step ?? 1
                value: Number(so.cur ?? 0)
                onMoved: v => win.optionSet(so.modelData.key, Math.round(v))
            }
        }
    }

    StyledText {
        visible: win.sel?.type === "weather" && !Weather.city
        Layout.fillWidth: true
        wrapMode: Text.Wrap
        size: "small"
        color: Theme.colors.m3onSurfaceVariant
        text: I18n.tr("Đặt thành phố trong Cài đặt → Chung → Thời tiết")
    }
    StyledText {
        visible: win.sel?.type === "usage" && (W.opt(win.sel, "metrics") ?? []).includes("gpu") && !SysInfo.gpu
        Layout.fillWidth: true
        wrapMode: Text.Wrap
        size: "small"
        color: Theme.colors.m3onSurfaceVariant
        text: Sys.gpuHint(SysInfo.probe) === "intel" ? I18n.tr("GPU Intel không có số đo cho người dùng thường (cần quyền perfmon) — mục GPU sẽ ẩn.")
            : I18n.tr("Chưa đọc được GPU (cần nvidia-smi) — mục GPU sẽ ẩn.")
    }
}
