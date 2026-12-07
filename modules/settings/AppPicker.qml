import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import qs.theme
import qs.services
import qs.components
import "../../lib/launcher.js" as L

// Pick one of the installed apps (icon, name, description, app-id), filtered as you type; Enter
// takes the only match / an exact app-id, or the typed text as an app-id when nothing matches
// (lib/launcher.js enterPick). Used by window rules and the dock's pinned apps.
ColumnLayout {
    id: root

    property string title: I18n.tr("Thêm ứng dụng")
    property var exclude: []              // app-ids not offered (already there)
    signal picked(string id)

    function idOf(e: var): string { return e.startupClass || e.id; }
    function pick(id: string): void { if (!id) return; root.picked(id); search.text = ""; }
    readonly property string query: search.text
    readonly property var matches: {
        const q = query.trim().toLowerCase();
        return Apps.list.filter(e => root.exclude.indexOf(root.idOf(e)) < 0)
            .filter(e => !q || (e.name + " " + (e.comment ?? "") + " " + root.idOf(e)).toLowerCase().indexOf(q) >= 0)
            .sort((x, y) => x.name.toLowerCase().localeCompare(y.name.toLowerCase()));
    }

    spacing: 6
    StyledText { text: root.title; font.weight: Font.DemiBold }
    TextBox {
        id: search
        Layout.fillWidth: true
        boxWidth: 400
        placeholder: I18n.tr("Gõ tên ứng dụng để lọc, hoặc app-id rồi Enter")
        onCommitted: t => root.pick(L.enterPick(t, root.matches.map(e => root.idOf(e))))
    }
    StyledRect {
        Layout.fillWidth: true
        implicitHeight: Math.min(360, list.contentHeight + 12)
        radius: Theme.rounding.normal
        color: Theme.colors.m3surfaceContainerLow
        ListView {
            id: list
            anchors.fill: parent
            anchors.margins: 6
            clip: true
            model: root.matches
            delegate: StyledRect {
                id: appItem
                required property var modelData
                width: ListView.view.width
                height: 54
                radius: Theme.rounding.normal
                color: "transparent"
                RowLayout {
                    anchors.fill: parent
                    anchors.leftMargin: 10; anchors.rightMargin: 10
                    spacing: 12
                    IconImage { implicitSize: 34; source: Quickshell.iconPath(appItem.modelData.icon ?? "", "application-x-executable") }
                    ColumnLayout {
                        Layout.fillWidth: true
                        spacing: 0
                        StyledText { text: appItem.modelData.name; font.weight: Font.DemiBold; Layout.fillWidth: true; elide: Text.ElideRight }
                        StyledText { text: (appItem.modelData.comment || root.idOf(appItem.modelData)); size: "small"; color: Theme.colors.m3onSurfaceVariant; Layout.fillWidth: true; elide: Text.ElideRight }
                    }
                    StyledText { text: root.idOf(appItem.modelData); size: "small"; color: Theme.colors.m3outline }
                    MaterialIcon { icon: "add"; color: Theme.colors.m3primary }
                }
                StateLayer { radius: appItem.radius; onActivated: root.pick(root.idOf(appItem.modelData)) }
            }
        }
    }
}
