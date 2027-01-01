import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../../lib/filebrowser.js" as FB
import "../../../lib/fuzzy.js" as Fz
import "../../../lib/localsend.js" as LS
import "../../../lib/trash.js" as T

Item {
    id: root

    required property var can
    property string query: ""
    property var sort: ({ key: "date", desc: true })
    property var pickState: FB.NO_PICK
    readonly property var shown: T.arrange(root.can.entries, query, sort, Fz.fold)
    readonly property var chosen: { const on = new Set(pickState.sel); return shown.filter(e => on.has(e.p)); }
    readonly property string status: I18n.tr("%1 mục").arg(shown.length) + (chosen.length ? "   |   " + I18n.tr("%1 mục đã chọn").arg(chosen.length) : "")
    signal menu(point at)
    signal opened(var entry)
    signal purging()
    signal dropped(var urls, string dir)

    function focusList(): void { list.forceActiveFocus(); }
    function pickAll(): void { pickState = FB.pickAll(shown); }
    function key(e: var): bool {
        const ctrl = e.modifiers & Qt.ControlModifier, k = e.key;
        if (k === Qt.Key_Delete) { if (!e.isAutoRepeat) purging(); }
        else if (ctrl && k === Qt.Key_A) pickAll();
        else if (k === Qt.Key_Escape && pickState.sel.length) pickState = FB.pickNone();
        else if (k === Qt.Key_Up || k === Qt.Key_Down || k === Qt.Key_Home || k === Qt.Key_End) step(k, e.modifiers & Qt.ShiftModifier);
        else if ((k === Qt.Key_Return || k === Qt.Key_Enter) && chosen.length === 1) opened(chosen[0]);
        else return false;
        return true;
    }
    function step(k: int, extend: bool): void {
        if (!shown.length) return;
        const last = shown.length - 1, at = list.currentIndex;
        const to = k === Qt.Key_Home ? 0 : k === Qt.Key_End ? last : at < 0 ? 0 : Math.max(0, Math.min(last, at + (k === Qt.Key_Up ? -1 : 1)));
        list.currentIndex = to;
        list.positionViewAtIndex(to, ListView.Contain);
        pickState = FB.pick(pickState, shown, to, extend ? "range" : "");
    }
    onShownChanged: {
        const there = new Set(shown.map(e => e.p)), sel = pickState.sel.filter(p => there.has(p));
        if (sel.length !== pickState.sel.length) pickState = { sel, anchor: -1 };
    }
    onVisibleChanged: if (!visible) pickState = FB.NO_PICK

    readonly property real dateWidth: 150
    readonly property bool roomy: width >= 560
    readonly property real sizeWidth: roomy ? 90 : 0
    readonly property real nameShare: roomy ? 0.45 : 1
    readonly property real flexible: Math.max(120, width - dateWidth - sizeWidth - Theme.padding.normal * 2)
    readonly property var heads: [["name", I18n.tr("Tên"), flexible * nameShare], ["path", I18n.tr("Chỗ cũ"), flexible * (1 - nameShare)], ["date", I18n.tr("Ngày xoá"), dateWidth], ["size", I18n.tr("Kích thước"), sizeWidth]]

    EntryDrop { radius: Theme.rounding.normal; dir: FB.TRASH; onTook: (urls, dir) => root.dropped(urls, dir) }
    Row {
        id: header
        anchors { left: parent.left; right: parent.right; top: parent.top; leftMargin: Theme.padding.normal; rightMargin: Theme.padding.normal }
        height: 34
        Repeater {
            model: root.heads
            Item {
                id: head
                required property var modelData
                readonly property bool on: root.sort.key === modelData[0]
                visible: modelData[2] > 0
                width: modelData[2]
                height: header.height
                StyledText {
                    id: headText
                    anchors { left: parent.left; leftMargin: Theme.padding.small; verticalCenter: parent.verticalCenter }
                    width: Math.min(implicitWidth, parent.width - 28)
                    text: head.modelData[1]
                    size: "small"
                    elide: Text.ElideRight
                    marquee: false
                    color: Theme.colors.m3onSurfaceVariant
                }
                MaterialIcon { visible: head.on; anchors { left: headText.right; leftMargin: 4; verticalCenter: parent.verticalCenter } icon: root.sort.desc ? "arrow_downward" : "arrow_upward"; font.pixelSize: 14; color: Theme.colors.m3primary }
                StateLayer {
                    radius: Theme.rounding.small
                    says: head.modelData[1]
                    onActivated: root.sort = { key: head.modelData[0], desc: head.on ? !root.sort.desc : head.modelData[0] === "date" || head.modelData[0] === "size" }
                }
            }
        }
    }
    Rectangle { id: line; anchors { left: parent.left; right: parent.right; top: header.bottom } height: 1; color: Theme.colors.m3outlineVariant }
    MouseArea {
        anchors.fill: list
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        onPressed: m => {
            root.focusList();
            root.pickState = FB.pickNone();
            if (m.button === Qt.RightButton) root.menu(mapToItem(null, m.x, m.y));
        }
    }
    ListView {
        id: list
        anchors { left: parent.left; right: parent.right; top: line.bottom; bottom: parent.bottom; margins: Theme.spacing.small }
        model: root.shown
        clip: true
        interactive: contentHeight > height
        boundsBehavior: Flickable.StopAtBounds
        currentIndex: -1
        reuseItems: true
        delegate: StyledRect {
            id: row
            required property var modelData
            required property int index
            readonly property bool on: root.pickState.sel.indexOf(modelData.p) >= 0
            readonly property color ink: on ? Theme.colors.m3onSecondaryContainer : Theme.colors.m3onSurface
            width: list.width
            height: 36
            radius: Theme.rounding.small
            color: on ? Theme.colors.m3secondaryContainer : "transparent"
            border.width: list.activeFocus && list.currentIndex === index ? 1 : 0
            border.color: Theme.colors.m3primary
            Row {
                anchors { fill: parent; leftMargin: Theme.padding.small }
                Item {
                    width: root.heads[0][2]
                    height: parent.height
                    MaterialIcon { id: glyph; anchors.verticalCenter: parent.verticalCenter; icon: row.modelData.d ? "folder" : "draft"; font.pixelSize: 20; color: row.on ? row.ink : Theme.colors.m3primary }
                    StyledText { anchors { left: glyph.right; leftMargin: Theme.spacing.normal; right: parent.right; rightMargin: Theme.spacing.normal; verticalCenter: parent.verticalCenter } text: FB.shown(encodeURIComponent(row.modelData.n)); elide: Text.ElideMiddle; marquee: false; color: row.ink }
                }
                StyledText { visible: root.roomy; width: root.heads[1][2]; rightPadding: Theme.spacing.normal; anchors.verticalCenter: parent.verticalCenter; text: FB.shown(encodeURIComponent(row.modelData.path.slice(0, row.modelData.path.lastIndexOf("/")) || "/")); size: "small"; elide: Text.ElideMiddle; marquee: false; color: row.on ? row.ink : Theme.colors.m3onSurfaceVariant }
                StyledText { width: root.dateWidth; anchors.verticalCenter: parent.verticalCenter; text: row.modelData.deleted ? Qt.formatDateTime(new Date(row.modelData.deleted), "dd/MM/yyyy hh:mm") : "—"; size: "small"; marquee: false; color: row.on ? row.ink : Theme.colors.m3onSurfaceVariant }
                StyledText { visible: root.roomy; width: root.sizeWidth; anchors.verticalCenter: parent.verticalCenter; text: row.modelData.s >= 0 ? LS.sizeText(row.modelData.s) : ""; size: "small"; marquee: false; color: row.on ? row.ink : Theme.colors.m3onSurfaceVariant }
            }
            StateLayer {
                tabStop: false
                acceptedButtons: Qt.LeftButton | Qt.RightButton
                onActivated: m => {
                    root.focusList();
                    list.currentIndex = row.index;
                    const ctrl = m.modifiers & Qt.ControlModifier, shift = m.modifiers & Qt.ShiftModifier;
                    if (m.button !== Qt.RightButton) root.pickState = FB.pick(root.pickState, root.shown, row.index, shift ? ctrl ? "addrange" : "range" : ctrl ? "toggle" : "");
                    else {
                        if (!row.on) root.pickState = FB.pick(root.pickState, root.shown, row.index, "");
                        root.menu(mapToItem(null, m.x, m.y));
                    }
                }
                onDoubleClicked: m => { if (m.button === Qt.LeftButton) root.opened(row.modelData); }
            }
        }
    }
    Column {
        anchors.centerIn: list
        spacing: Theme.spacing.normal
        visible: root.can.loaded && root.shown.length === 0
        MaterialIcon { anchors.horizontalCenter: parent.horizontalCenter; icon: root.query ? "search_off" : "delete"; font.pixelSize: 56; color: Theme.colors.m3outline }
        StyledText { anchors.horizontalCenter: parent.horizontalCenter; color: Theme.colors.m3onSurfaceVariant; text: root.query ? I18n.tr("Không có mục nào khớp") : I18n.tr("Thùng rác trống") }
    }
}
