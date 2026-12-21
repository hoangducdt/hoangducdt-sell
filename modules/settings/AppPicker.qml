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
// (lib/launcher.js enterPick). `extra` adds entries (e.g. installed games); `includeRunning`
// appends open windows whose app_id is not already listed.
ColumnLayout {
    id: root

    property string title: I18n.tr("Thêm ứng dụng")
    property string placeholder: I18n.tr("Gõ tên ứng dụng để lọc, hoặc app-id rồi Enter")
    property var exclude: []              // app-ids not offered (already there)
    property var extra: []                // [{ id, name, comment, icon, image }] shown alongside installed apps
    property bool includeRunning: true    // include open Niri windows not in Apps.list
    property int maxListHeight: 300
    signal picked(string id)
    signal pickedEntry(var entry)

    // (a Steam-made game shortcut: the game's window id, so it merges with the game from `extra`)
    function idOf(e: var): string { return L.steamAppId(e) || e.startupClass || e.id || ""; }
    function pick(id: string, entry: var): void {
        if (!id) return;
        root.picked(id);
        root.pickedEntry(entry ?? null);
        search.text = "";
    }
    readonly property string query: search.text
    readonly property var matches: {
        const q = query.trim().toLowerCase();
        const ex = root.exclude ?? [];
        const seen = {};
        const all = [];
        function add(item) {
            const id = root.idOf(item);
            if (!id || ex.indexOf(id) >= 0 || seen[id]) return;
            seen[id] = true;
            all.push(item);
        }
        for (const e of (root.extra ?? [])) add(e);
        if (root.includeRunning) {
            for (const w of (Niri.windows ?? [])) {
                const a = w?.app_id ?? "";
                if (!a || Apps.lookup(a)) continue;
                add({ id: a, name: w.title || a, comment: I18n.tr("Đang mở"), icon: a });
            }
        }
        const apps = Apps.list.filter(e => ex.indexOf(root.idOf(e)) < 0 && !seen[root.idOf(e)])
            .sort((x, y) => x.name.toLowerCase().localeCompare(y.name.toLowerCase()));
        for (const e of apps) add(e);
        if (!q) return all;
        return all.filter(e => (String(e.name ?? "") + " " + String(e.comment ?? "") + " " + root.idOf(e)).toLowerCase().indexOf(q) >= 0);
    }

    spacing: 6
    StyledText { visible: root.title !== ""; text: root.title; font.weight: Font.DemiBold }
    TextBox {
        id: search
        Layout.fillWidth: true
        boxWidth: 400
        placeholder: root.placeholder
        onCommitted: t => {
            const id = L.enterPick(t, root.matches.map(e => root.idOf(e)));
            const entry = root.matches.find(e => root.idOf(e) === id) ?? null;
            root.pick(id, entry);
        }
    }
    StyledRect {
        Layout.fillWidth: true
        implicitHeight: Math.min(root.maxListHeight, list.contentHeight + 12)
        visible: root.matches.length > 0
        radius: Theme.rounding.normal
        color: Theme.colors.m3surfaceContainerLow
        ListView {
            id: list
            anchors.fill: parent
            anchors.margins: 6
            clip: true
            // no off-screen buffer: ListView fills it ~200 ms later with asynchronous incubation, and
            // closing Settings then destroyed the page mid-incubation (WARN "Cannot create delegate",
            // audit 6.160.8 P5-4); the list is at most a few rows tall, its visible rows are made at once
            cacheBuffer: 0
            model: root.matches
            delegate: StyledRect {
                id: appItem
                required property var modelData
                readonly property string img: appItem.modelData.image ?? ""
                width: ListView.view.width
                height: 54
                radius: Theme.rounding.normal
                color: "transparent"
                RowLayout {
                    anchors.fill: parent
                    anchors.leftMargin: 10; anchors.rightMargin: 10
                    spacing: 12
                    Item {
                        implicitWidth: 34; implicitHeight: 34
                        Image {
                            visible: appItem.img !== ""
                            anchors.fill: parent
                            source: appItem.img
                            fillMode: Image.PreserveAspectCrop
                            sourceSize.width: 68; sourceSize.height: 68
                            asynchronous: true
                        }
                        IconImage {
                            visible: appItem.img === ""
                            anchors.centerIn: parent
                            implicitSize: 34
                            source: Icons.path(appItem.modelData.icon ?? "", "application-x-executable")
                        }
                    }
                    ColumnLayout {
                        Layout.fillWidth: true
                        spacing: 0
                        StyledText { text: appItem.modelData.name ?? root.idOf(appItem.modelData); font.weight: Font.DemiBold; Layout.fillWidth: true; elide: Text.ElideRight }
                        StyledText { text: (appItem.modelData.comment || root.idOf(appItem.modelData)); size: "small"; color: Theme.colors.m3onSurfaceVariant; Layout.fillWidth: true; elide: Text.ElideRight }
                    }
                    StyledText { text: root.idOf(appItem.modelData); size: "small"; color: Theme.colors.m3outline }
                    MaterialIcon { icon: "add"; color: Theme.colors.m3primary }
                }
                StateLayer { radius: appItem.radius; onActivated: root.pick(root.idOf(appItem.modelData), appItem.modelData) }
            }
        }
    }
}
