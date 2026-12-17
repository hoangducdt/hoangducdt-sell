import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import qs.theme
import qs.services
import qs.components
import qs.config
import "../../lib/niri.js" as N
import "../../lib/switcher.js" as Sw

// Alt+Tab window switcher (most-recently-used order). niri binds Alt+Tab / Alt+Shift+Tab to
// `switcher next|prev`; releasing Alt focuses the selected window, Esc cancels.
// 6.94 (switcher.style, lib/switcher.js): carousel (a row of cards), grid (rows; Up / Down move a
// row), compact (a list) — every window on every workspace.
DrawerWindow {
    id: win

    open: ShellState.openPanel === "switcher"
    property var list: []
    property int index: 0

    // The release of Alt is only delivered if Alt was still held when we got keyboard focus
    // (opening goes through a spawned `qs ipc` call). A quick tap may release it earlier, so
    // commit automatically shortly after the last Tab unless a key event shows Alt is still down.
    property bool altSeen: false
    Timer { id: autoCommit; interval: 900; onTriggered: if (win.open && !win.altSeen) win.commit() }
    function step(d: int): void {
        autoCommit.restart();
        if (!open) {
            altSeen = false;
            list = N.mruWindows(Niri.windows);
            if (list.length === 0) return;
            index = list.length > 1 ? (d > 0 ? 1 : list.length - 1) : 0;
            ShellState.toggle("switcher", "");
            return;
        }
        if (list.length) index = Sw.move(index, d > 0 ? "next" : "prev", list.length, cols, style);
    }
    function moveBy(dir: string): void {
        autoCommit.restart();
        if (list.length) index = Sw.move(index, dir, list.length, cols, style);
    }
    readonly property string style: Sw.style(Config.get("switcher.style", "carousel"))
    readonly property int cellW: 160
    readonly property int cols: style === "grid" ? Sw.cols(list.length, width - 160, cellW) : list.length
    function commit(): void {
        const w = list[index];
        ShellState.close();
        if (w) Niri.action("focus-window", "--id", String(w.id));
    }
    function iconFor(w: var): string {
        const e = Apps.lookup(w.app_id ?? "");
        return Icons.path(e?.icon ?? w.app_id ?? "", "application-x-executable");
    }

    layerNamespace: "sell-switcher"
    panelCard: card

    Item {
        anchors.fill: parent
        focus: win.open
        Keys.onReleased: e => {
            if (e.key === Qt.Key_Alt || e.key === Qt.Key_Meta || e.key === Qt.Key_Super_L || e.key === Qt.Key_Super_R) win.commit();
        }
        Keys.onPressed: e => {
            if (e.modifiers & (Qt.AltModifier | Qt.MetaModifier)) win.altSeen = true;
            if (e.key === Qt.Key_Escape) { ShellState.close(); e.accepted = true; }
            else if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter) { win.commit(); e.accepted = true; }
            else if (e.key === Qt.Key_Right || e.key === Qt.Key_Tab) { win.step(1); e.accepted = true; }
            else if (e.key === Qt.Key_Left || e.key === Qt.Key_Backtab) { win.step(-1); e.accepted = true; }
            else if (e.key === Qt.Key_Down) { win.moveBy("down"); e.accepted = true; }
            else if (e.key === Qt.Key_Up) { win.moveBy("up"); e.accepted = true; }
        }
    }
    MouseArea { anchors.fill: parent; onClicked: ShellState.close() }

    EdgePanel {
        id: card
        edges: ["top"]
        open: win.open
        padding: Theme.padding.large
        readonly property int rows: Math.ceil(Math.max(1, win.list.length) / Math.max(1, win.cols))
        panelWidth: win.style === "compact" ? Math.min(width - 120, 560)
            : win.style === "grid" ? win.cols * win.cellW + Theme.padding.large * 2
            : Math.min(width - 120, win.list.length * win.cellW - Theme.spacing.normal + Theme.padding.large * 2)
        panelHeight: win.style === "compact" ? Math.min(10, Math.max(1, win.list.length)) * 48 - 4 + Theme.padding.large * 2
            : win.style === "grid" ? Math.min(4, rows) * 160 + Theme.padding.large * 2
            : 170

        // carousel: one row of cards
        ListView {
            visible: win.style === "carousel"
            anchors.fill: parent
            orientation: ListView.Horizontal
            spacing: Theme.spacing.normal
            model: win.style === "carousel" ? win.list : []
            currentIndex: win.index
            highlightMoveDuration: 120
            clip: true
            delegate: SwitcherCard {
                width: 150; height: ListView.view.height
                sel: index === win.index; iconSource: win.iconFor(modelData)
                onChosen: i => { win.index = i; win.commit(); }
            }
        }
        // grid: rows of cards (Up / Down a row)
        GridView {
            visible: win.style === "grid"
            anchors.fill: parent
            cellWidth: win.cellW; cellHeight: 160
            model: win.style === "grid" ? win.list : []
            currentIndex: win.index
            highlightMoveDuration: 120
            clip: true
            delegate: SwitcherCard {
                width: 150; height: 150
                sel: index === win.index; iconSource: win.iconFor(modelData)
                onChosen: i => { win.index = i; win.commit(); }
            }
        }
        // compact: a list of rows
        ListView {
            visible: win.style === "compact"
            anchors.fill: parent
            spacing: 4
            model: win.style === "compact" ? win.list : []
            currentIndex: win.index
            highlightMoveDuration: 120
            clip: true
            delegate: SwitcherCard {
                width: ListView.view.width; height: 44
                compact: true
                sel: index === win.index; iconSource: win.iconFor(modelData)
                onChosen: i => { win.index = i; win.commit(); }
            }
        }
    }
}
