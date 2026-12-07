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
import "../../lib/barmods.js" as BM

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
    // outside the widget editors (Settings: the dashboard's Performance tab, the bar's resources module):
    // no opacity; options left out; flat = one row of cells, no look per cell (the bar's text)
    property bool asWidget: true
    property var hideKeys: []
    property bool flat: false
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

    OptLabel { visible: win.asWidget; text: I18n.tr("Độ đục") }
    ValueSlider {
        visible: win.asWidget; from: 0.2; to: 1; stepSize: 0.05; decimals: 2; value: win.sel?.opacity ?? 1; onMoved: v => win.opacitySet(Math.round(v * 100) / 100) }

    Repeater {
        model: (win.selType?.schema ?? []).filter(s => win.hideKeys.indexOf(s.key) < 0)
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
                // Drag as in Settings (the bar's modules, the dock's pinned apps): the chip stays dimmed in
                // place, a ghost follows the pointer, a line shows where it lands; "new row" lights up
                property string dragId: ""
                property point dragPos: Qt.point(0, 0)          // in arr
                property var dropSlot: null                     // { row, idx }; row === rows.length: a new row
                function rectsOf(f: var): var { return f.children.filter(c => c.cellId !== undefined && c.visible).map(c => ({ x: c.x, y: c.y, w: c.width, h: c.height })); }
                function slotAt(p: point): var {
                    for (let i = 0; i < rowsRep.count; i++) {
                        if (win.flat && i > 0) break;
                        const box = rowsRep.itemAt(i);
                        if (!box) continue;
                        const b = box.mapFromItem(arr, p.x, p.y);
                        if (b.x < -12 || b.y < -4 || b.x > box.width + 12 || b.y > box.height + 4) continue;
                        const q = box.flow.mapFromItem(arr, p.x, p.y);
                        return { row: i, idx: BM.insertIndex(rectsOf(box.flow), q.x, q.y) };
                    }
                    if (win.flat) return null;
                    const nb = newRow.mapFromItem(arr, p.x, p.y);
                    return nb.x >= -12 && nb.x <= newRow.width + 12 && nb.y >= -8 && nb.y <= newRow.height + 8 ? { row: arr.rows.length, idx: 0 } : null;
                }
                function drop(): void {
                    if (dragId && dropSlot) win.rowsSet(W.moveCell(arr.rows, dragId, dropSlot.row, dropSlot.idx));
                    dragId = ""; dropSlot = null;
                }
                Repeater {
                    id: rowsRep
                    model: arr.rows
                    StyledRect {
                        id: rowBox
                        required property var modelData
                        required property int index
                        readonly property alias flow: rowFlow
                        Layout.fillWidth: true
                        implicitHeight: rowFlow.implicitHeight + (win.flat ? 16 : 26)
                        radius: Theme.rounding.normal
                        color: Qt.alpha(Theme.colors.m3onSurface, 0.05)
                        border.width: 1
                        border.color: Qt.alpha(Theme.colors.m3onSurface, 0.1)
                        StyledText { visible: !win.flat; x: 8; y: 4; text: I18n.tr("Hàng ") + (rowBox.index + 1); font.pixelSize: 10; color: Theme.colors.m3outline }
                        Flow {
                            id: rowFlow
                            anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
                            anchors.margins: 8; anchors.topMargin: win.flat ? 8 : 18
                            spacing: 6
                            Repeater {
                                model: rowBox.modelData
                                StyledRect {
                                    id: chip
                                    required property string modelData
                                    readonly property string cellId: modelData
                                    readonly property bool picked: win.rowSel === modelData
                                    implicitWidth: cr.implicitWidth + 20
                                    implicitHeight: 34
                                    radius: Theme.rounding.full
                                    color: Theme.tint(Theme.colors.m3secondaryContainer)
                                    border.width: picked ? 2 : 0
                                    border.color: Theme.colors.m3primary
                                    opacity: arr.dragId === modelData ? 0.35 : 1
                                    RowLayout {
                                        id: cr
                                        anchors.centerIn: parent
                                        spacing: 4
                                        MaterialIcon { icon: "drag_indicator"; font.pixelSize: 16; color: Theme.colors.m3onSecondaryContainer }
                                        StyledText { text: arr.label(chip.modelData); size: "small"; color: Theme.colors.m3onSecondaryContainer }
                                        IconButton {
                                            icon: "close"; padding: 0
                                            onClicked: { if (win.rowSel === chip.modelData) win.rowSel = ""; win.rowsSet(W.toggleMetric(arr.rows, chip.modelData)); }
                                        }
                                    }
                                    // a click picks it (its look, its disk)
                                    TapHandler { onTapped: win.rowSel = chip.picked ? "" : chip.modelData }
                                    DragHandler {
                                        target: null
                                        cursorShape: Qt.ClosedHandCursor
                                        // the page's Flickable must not take the drag over
                                        grabPermissions: PointerHandler.TakeOverForbidden
                                        onActiveChanged: {
                                            if (active) { arr.dragId = chip.modelData; arr.dropSlot = null; }
                                            else Qt.callLater(arr.drop);      // after `canceled`, which clears the slot
                                        }
                                        onCanceled: arr.dropSlot = null
                                        onCentroidChanged: if (active) {
                                            arr.dragPos = chip.mapToItem(arr, centroid.position.x, centroid.position.y);
                                            arr.dropSlot = arr.slotAt(arr.dragPos);
                                        }
                                    }
                                    HoverHandler { cursorShape: Qt.OpenHandCursor }
                                }
                            }
                        }
                        // insertion line where the dragged chip will land in this row
                        Rectangle {
                            readonly property var m: arr.dragId !== "" && arr.dropSlot && arr.dropSlot.row === rowBox.index
                                ? BM.dropMarker(arr.rectsOf(rowFlow), arr.dropSlot.idx, rowFlow.spacing) : null
                            visible: !!m
                            z: 99
                            x: m ? rowFlow.x + m.x - 1.5 : 0
                            y: m ? rowFlow.y + m.y : 0
                            width: 3; height: m ? m.h : 0
                            radius: 1.5
                            color: Theme.colors.m3primary
                        }
                    }
                }
                // drop here for a new row
                StyledRect {
                    id: newRow
                    readonly property bool hot: arr.dragId !== "" && !!arr.dropSlot && arr.dropSlot.row === arr.rows.length
                    visible: !win.flat
                    Layout.fillWidth: true
                    implicitHeight: 30
                    radius: Theme.rounding.normal
                    color: hot ? Qt.alpha(Theme.colors.m3primary, 0.12) : "transparent"
                    border.width: hot ? 2 : 1
                    border.color: hot ? Theme.colors.m3primary : Qt.alpha(Theme.colors.m3onSurface, 0.18)
                    StyledText { anchors.centerIn: parent; text: I18n.tr("Kéo vào đây để tạo hàng mới"); size: "small"; color: newRow.hot ? Theme.colors.m3primary : Theme.colors.m3outline }
                }
                // the ghost following the pointer (beside it, so the line under the pointer stays visible);
                // a zero-height holder in the layout, drawn over everything
                Item {
                    id: ghostHolder
                    Layout.fillWidth: true
                    Layout.preferredHeight: 0
                    z: 100
                    StyledRect {
                        visible: arr.dragId !== ""
                        x: arr.dragPos.x - ghostHolder.x + 14
                        y: arr.dragPos.y - ghostHolder.y - height - 6
                        opacity: 0.9
                        implicitWidth: gl.implicitWidth + 24
                        implicitHeight: 34
                        radius: Theme.rounding.full
                        color: Theme.colors.m3primary
                        StyledText { id: gl; anchors.centerIn: parent; text: arr.dragId ? arr.label(arr.dragId) : ""; size: "small"; font.weight: Font.Bold; color: Theme.colors.m3onPrimary }
                    }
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
                        visible: win.rowSel !== "net" && !win.flat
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
        // (the cells shown — the old `metrics` key kept its default [cpu, gpu, ram] for every widget made
        // with rows, so the hint showed without a GPU cell)
        visible: win.sel?.type === "usage" && W.usageRows(win.sel.options).some(r => r.includes("gpu") || r.includes("vram") || r.includes("gputemp")) && SysInfo.probe !== null && !SysInfo.gpu
        Layout.fillWidth: true
        wrapMode: Text.Wrap
        size: "small"
        color: Theme.colors.m3onSurfaceVariant
        text: Sys.gpuHint(SysInfo.probe) === "intel" ? I18n.tr("GPU Intel không có số đo cho người dùng thường (cần quyền perfmon) — mục GPU sẽ ẩn.")
            : I18n.tr("Chưa đọc được GPU (cần nvidia-smi) — mục GPU sẽ ẩn.")
    }
}
