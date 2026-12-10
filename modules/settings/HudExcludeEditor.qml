import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import qs.theme
import qs.services
import qs.components
import "../../lib/gamehud.js" as H

// The programs the FPS layer leaves alone (gameHud.exclude: process names, as /proc/<pid>/comm):
// each with its app's icon and name when an installed app starts it; added from the installed apps
// (the shared AppPicker — the app's command gives the process name) or from the games the layer
// has measured this session (a Steam / Proton game runs as its .exe, which no app entry names).
ColumnLayout {
    id: root
    property var names: []
    signal edited(var list)
    property bool adding: false
    property string note: ""
    spacing: Theme.spacing.small

    // installed apps by the process they start
    readonly property var byProc: {
        const m = {};
        for (const e of Apps.list) { const p = H.procOf(e.command); if (p && !m[p]) m[p] = e; }
        return m;
    }
    function add(n: string): void { if (n && root.names.indexOf(n) < 0) root.edited(root.names.concat([n])); }

    Flow {
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        Repeater {
            model: root.names
            StyledRect {
                id: chip
                required property string modelData
                readonly property var app: root.byProc[modelData] ?? null
                implicitWidth: row.implicitWidth + Theme.padding.normal * 2
                implicitHeight: 36
                radius: Theme.rounding.full
                color: Theme.tint(Theme.colors.m3secondaryContainer)
                RowLayout {
                    id: row
                    anchors.centerIn: parent
                    spacing: 6
                    IconImage { implicitSize: 20; source: Quickshell.iconPath(chip.app?.icon ?? "", "application-x-executable") }
                    StyledText { text: chip.app ? chip.app.name : chip.modelData; color: Theme.colors.m3onSecondaryContainer }
                    StyledText { visible: chip.app !== null; text: chip.modelData; size: "small"; color: Theme.colors.m3onSurfaceVariant }
                    IconButton { icon: "close"; padding: 0; tooltip: I18n.tr("Bỏ khỏi danh sách"); onClicked: root.edited(root.names.filter(n => n !== chip.modelData)) }
                }
            }
        }
        Chip { text: I18n.tr("Thêm"); icon: root.adding ? "expand_less" : "add"; selected: root.adding; onClicked: { root.adding = !root.adding; root.note = ""; } }
    }
    // games the layer measured this session, not on the list yet: one click
    Flow {
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        visible: root.adding && seenRep.count > 0
        StyledText { text: I18n.tr("Game vừa đo:"); size: "small"; color: Theme.colors.m3onSurfaceVariant; height: 32; verticalAlignment: Text.AlignVCenter }
        Repeater {
            id: seenRep
            model: GameHud.seen.filter(n => root.names.indexOf(n) < 0)
            Chip { required property string modelData; text: modelData; icon: "sports_esports"; onClicked: root.add(modelData) }
        }
    }
    StyledText { visible: root.note !== ""; Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3error; text: root.note }
    AppPicker {
        visible: root.adding
        Layout.fillWidth: true
        title: I18n.tr("Không đo ứng dụng")
        exclude: Apps.list.filter(e => root.names.indexOf(H.procOf(e.command)) >= 0).map(e => e.startupClass || e.id)
        onPicked: id => {
            const e = DesktopEntries.heuristicLookup(id);
            const p = e ? H.procOf(e.command) : id.toLowerCase().slice(0, H.COMM_MAX);
            if (!p) { root.note = I18n.tr("%1 chạy qua Steam / flatpak: chọn game đó trong \"Game vừa đo\" sau khi mở nó một lần").arg(e ? e.name : id); return; }
            root.note = "";
            root.add(p);
        }
    }
}
