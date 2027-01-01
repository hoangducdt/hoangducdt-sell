import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../../lib/filebrowser.js" as FB
import "../../../lib/localsend.js" as LS
import "../../../lib/fileops.js" as O

Item {
    id: root

    property var entries: []
    property var thumbs: ({})
    property var made: ({})
    property string mode: "large"
    property bool ext: true
    property bool compact: false
    property var cols: FB.COLS
    property var kinds: ({})
    property bool grouped: false
    readonly property var groupSizes: grouped ? FB.groupCounts(entries) : ({})
    signal resized(var cols)
    readonly property var cfg: FB.VIEWS[mode] || FB.VIEWS.large
    readonly property bool grid: cfg.grid
    readonly property bool wide: !!cfg.wide
    readonly property int rowH: compact ? 26 : 32
    property var special: ({})
    property var sort: ({ key: "name", desc: false })
    signal sorting(string key)
    property alias currentIndex: gridView.currentIndex
    readonly property var currentEntry: currentIndex >= 0 && currentIndex < entries.length ? entries[currentIndex] : null
    readonly property Item view: grid ? gridView : listView
    signal opened(var entry, bool newTab)
    signal menu(var entry, point at)
    signal blankMenu(point at)
    property var pickState: FB.NO_PICK
    readonly property var pickedSet: pickState.sel.reduce((o, p) => { o[p] = true; return o; }, {})
    signal picking(int index, string how)
    signal boxed(var indices, bool add, var base)
    signal cleared
    signal wantThumbs(var list)
    function askThumbs(): void {
        const v = view, top = v.contentY + 1, bottom = v.contentY + v.height - 2;
        wantThumbs(FB.thumbRange(entries, v.indexAt(v.contentX + 1, top), Math.max(v.indexAt(v.contentX + v.width - 2, bottom), v.indexAt(v.contentX + 1, bottom)), made));
    }
    Timer { id: thumbTimer; interval: 150; onTriggered: root.askThumbs() }
    onModeChanged: thumbTimer.restart()
    onHeightChanged: thumbTimer.restart()
    property var boxBase: FB.NO_PICK
    property bool clicking: false
    property bool covered: false
    signal dragging(var paths)
    signal dropped(var urls, string dir)
    function clicked(i: int, m: var): void {
        const ctrl = m.modifiers & Qt.ControlModifier, shift = m.modifiers & Qt.ShiftModifier;
        clicking = true;
        currentIndex = i;
        curPath = entries[i] && entries[i].p || "";
        clicking = false;
        if (m.button === Qt.RightButton && pickedSet[entries[i].p]) return;
        picking(i, ctrl && shift ? "addrange" : shift ? "range" : ctrl ? "toggle" : "one");
    }
    property bool keyMoving: false
    function keyed(): void { keyMoving = true; Qt.callLater(() => keyMoving = false); }
    property string curPath: ""
    onCurrentIndexChanged: {
        if (keyMoving) curPath = FB.pathAt(entries, currentIndex);
        if (!clicking && keyMoving && currentIndex >= 0) picking(currentIndex, "one");
    }
    function follow(): void { currentIndex = FB.follow(entries, curPath, pickState.sel); }
    function stand(path: string): void { curPath = path; Qt.callLater(follow); }
    onEntriesChanged: { Qt.callLater(follow); thumbTimer.restart(); }
    function moveKey(view: var, e: var): bool {
        if (!pickState.sel.length && FB.isMoveKey(e.key) && !(e.modifiers & (Qt.ControlModifier | Qt.AltModifier)) && view.count > 0) {
            e.accepted = true;
            view.currentIndex = Math.max(0, view.currentIndex);
            curPath = FB.pathAt(entries, currentIndex);
            picking(view.currentIndex, "one");
            return true;
        }
        return false;
    }
    function openKey(): void {
        const one = pickState.sel.length === 1 ? entries.findIndex(e => e && e.p === pickState.sel[0]) : -1;
        open(one >= 0 ? one : currentIndex, false);
    }

    readonly property var jumpKeys: ({ [Qt.Key_Home]: "home", [Qt.Key_End]: "end", [Qt.Key_PageUp]: "pageup", [Qt.Key_PageDown]: "pagedown" })
    function jumpKey(view: var, e: var, page: int): void {
        const how = jumpKeys[e.key];
        if (!how || e.modifiers & (Qt.ControlModifier | Qt.AltModifier)) return;
        e.accepted = true;
        view.currentIndex = FB.jump(view.currentIndex, view.count, how, page);
        view.positionViewAtIndex(view.currentIndex, GridView.Contain);
        if (!pickState.sel.length && view.currentIndex >= 0) { curPath = FB.pathAt(entries, view.currentIndex); picking(view.currentIndex, "one"); }
    }

    function open(i: int, newTab: bool): void { if (i >= 0 && i < entries.length) opened(entries[i], newTab); }
    function thumbOf(e: var): string { const f = thumbs[e.p]; return f ? FB.uri(f) : ""; }
    function focusView(): void { (grid ? gridView : listView).forceActiveFocus(); }
    function tipText(e: var): string {
        const b = O.cloudBadge(e);
        return FB.tipRows(e, kinds).map(r => I18n.tr(r[0]) + ": " + (r[2] === "date" ? dateOf(r[1]) : r[2] === "size" ? LS.sizeText(r[1]) : r[2] === "word" ? I18n.tr(r[1]) : r[1])).concat(b ? [I18n.tr("Trạng thái") + ": " + I18n.tr(b.label)] : []).join("\n");
    }
    function dateOf(ms: real): string { return ms > 0 ? Qt.formatDateTime(new Date(ms), "dd/MM/yyyy HH:mm") : ""; }

    EntryDrop {
        radius: Theme.rounding.normal
        onTook: urls => root.dropped(urls, "")
    }
    MouseArea {
        anchors { fill: parent; topMargin: root.grid ? 0 : Theme.spacing.small + listView.headerItem.height }
        acceptedButtons: Qt.RightButton
        onClicked: m => root.blankMenu(mapToItem(null, m.x, m.y))
    }
    GridView {
        id: gridView
        onContentYChanged: thumbTimer.restart()
        visible: root.grid
        anchors { fill: parent; margins: Theme.spacing.small }
        model: root.entries
        cellWidth: root.wide ? 280 : root.cfg.cell
        cellHeight: root.wide ? root.rowH : root.cfg.icon + 64
        flow: root.wide ? GridView.FlowTopToBottom : GridView.FlowLeftToRight
        clip: true
        focus: root.grid
        activeFocusOnTab: root.grid
        keyNavigationEnabled: true
        boundsBehavior: Flickable.StopAtBounds
        cacheBuffer: 400
        Keys.onReturnPressed: root.openKey()
        Keys.onEnterPressed: root.openKey()
        Keys.onPressed: e => { root.keyed(); if (!root.moveKey(gridView, e)) root.jumpKey(gridView, e, Math.max(1, Math.floor(height / cellHeight)) * Math.max(1, Math.floor(width / cellWidth))); }
        BoxSelect {
            id: gridBox
            view: gridView
            cellW: gridView.cellWidth
            cellH: gridView.cellHeight
            onStarted: root.boxBase = root.pickState
            onBoxed: (indices, add) => root.boxed(indices, add, root.boxBase)
            onCleared: root.cleared()
        }
        delegate: Item {
            id: cell
            required property var modelData
            required property int index
            width: gridView.cellWidth
            height: gridView.cellHeight
            StyledRect {
                anchors { fill: parent; margins: 3 }
                radius: Theme.rounding.small
                color: root.pickedSet[cell.modelData.p] ? Theme.colors.m3secondaryContainer : "transparent"
                border.width: cell.index === gridView.currentIndex && gridView.activeFocus ? 1 : 0
                border.color: Theme.colors.m3outline
                Item {
                    id: pic
                    x: root.wide ? 6 : (parent.width - width) / 2
                    y: root.wide ? (parent.height - height) / 2 : Theme.spacing.small
                    width: root.cfg.icon + 8; height: root.cfg.icon + 8
                    SysIcon {
                        anchors.centerIn: parent
                        visible: thumb.status !== Image.Ready
                        size: root.cfg.icon
                        names: FB.iconNames(cell.modelData, root.special)
                        fallback: FB.icon(cell.modelData)
                    }
                    Image {
                        id: thumb
                        anchors.fill: parent
                        source: root.thumbOf(cell.modelData)
                        sourceSize: Qt.size(pic.width * 2, pic.height * 2)
                        fillMode: Image.PreserveAspectFit
                        asynchronous: true
                        cache: false
                    }
                    CloudBadge { anchors { right: parent.right; bottom: parent.bottom } entry: cell.modelData; size: root.cfg.icon >= 64 ? 18 : 14 }
                    MaterialIcon { anchors { left: parent.left; bottom: parent.bottom } icon: "shortcut"; font.pixelSize: 18; color: Theme.colors.m3onSurface; visible: !!cell.modelData.l && thumb.status !== Image.Ready }
                }
                StyledText {
                    x: root.wide ? pic.x + pic.width + 6 : 4
                    y: root.wide ? (parent.height - height) / 2 : pic.y + pic.height + Theme.spacing.small
                    width: root.wide ? parent.width - x - 4 : parent.width - 8
                    text: FB.displayName(cell.modelData, root.ext)
                    horizontalAlignment: root.wide ? Text.AlignLeft : Text.AlignHCenter
                    wrapMode: root.wide ? Text.NoWrap : Text.Wrap
                    maximumLineCount: root.wide ? 1 : 2
                    elide: Text.ElideRight
                    marquee: false
                    size: "small"
                    opacity: cell.modelData.h ? 0.6 : 1
                }
                MaterialIcon {
                    id: check
                    readonly property bool on: !!root.pickedSet[cell.modelData.p]
                    x: 6; y: 6; z: 2
                    visible: on || cellLayer.hovered || checkArea.containsMouse
                    icon: on ? "check_box" : "check_box_outline_blank"
                    fill: on ? 1 : 0
                    font.pixelSize: 18
                    color: on ? Theme.colors.m3primary : Theme.colors.m3onSurfaceVariant
                    MouseArea { id: checkArea; anchors { fill: parent; margins: -3 } hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: { root.picking(cell.index, "toggle"); gridView.forceActiveFocus(); } }
                }
                Tooltip { target: cell; hovered: cellLayer.hovered && !checkArea.containsMouse && !root.covered; text: root.tipText(cell.modelData) }
                StateLayer {
                    tabStop: false
                    id: cellLayer
                    Drag.dragType: Drag.Automatic
                    Drag.supportedActions: Qt.CopyAction
                    Drag.mimeData: ({ "text/uri-list": O.uriListText(O.dragPaths(cell.modelData.p, root.pickState.sel)) })
                    Drag.active: cellDrag.active
                    Drag.onDragStarted: root.dragging(O.dragPaths(cell.modelData.p, root.pickState.sel))
                    Drag.onDragFinished: root.dragging([])
                    DragHandler { id: cellDrag; target: null }
                    acceptedButtons: Qt.LeftButton | Qt.RightButton | Qt.MiddleButton
                    onActivated: m => { root.clicked(cell.index, m); gridView.forceActiveFocus(); if (m.button === Qt.MiddleButton && cell.modelData.d) root.open(cell.index, true); else if (m.button === Qt.RightButton) root.menu(cell.modelData, mapToItem(null, m.x, m.y)); }
                    onDoubleClicked: m => { if (m.button === Qt.LeftButton) root.open(cell.index, false); }
                }
                EntryDrop { enabled: !!cell.modelData.d; dir: cell.modelData.p; onTook: (urls, dir) => root.dropped(urls, dir) }
            }
        }
    }

    ListView {
        id: listView
        onContentYChanged: thumbTimer.restart()
        visible: !root.grid
        anchors { fill: parent; margins: Theme.spacing.small }
        model: root.entries
        currentIndex: gridView.currentIndex
        onCurrentIndexChanged: gridView.currentIndex = currentIndex
        clip: true
        focus: !root.grid
        activeFocusOnTab: !root.grid
        keyNavigationEnabled: true
        boundsBehavior: Flickable.StopAtBounds
        Keys.onReturnPressed: root.openKey()
        Keys.onEnterPressed: root.openKey()
        Keys.onPressed: e => { root.keyed(); if (!root.moveKey(listView, e)) root.jumpKey(listView, e, Math.floor((height - 32) / root.rowH)); }
        BoxSelect {
            id: listBox
            view: listView
            cellW: listView.width
            cellH: root.rowH
            onStarted: root.boxBase = root.pickState
            onBoxed: (indices, add) => root.boxed(indices, add, root.boxBase)
            onCleared: root.cleared()
        }
        headerPositioning: ListView.OverlayHeader
        section.property: root.grouped ? "g" : ""
        section.criteria: ViewSection.FullString
        section.delegate: Item {
            id: band
            required property string section
            width: listView.width
            height: 34
            Row {
                anchors { left: parent.left; leftMargin: Theme.padding.normal; verticalCenter: parent.verticalCenter; verticalCenterOffset: 2 }
                spacing: Theme.spacing.normal
                StyledText { anchors.verticalCenter: parent.verticalCenter; text: I18n.tr(band.section) + "  (" + (root.groupSizes[band.section] || 0) + ")"; color: Theme.colors.m3primary; marquee: false }
            }
            Rectangle { anchors { left: parent.left; right: parent.right; bottom: parent.bottom; leftMargin: Theme.padding.normal; rightMargin: Theme.padding.normal } height: 1; color: Theme.colors.m3outlineVariant }
        }
        header: Rectangle {
            z: 2
            width: listView.width
            height: 32
            color: Theme.colors.m3surface
            Row {
                height: 32
                leftPadding: Theme.padding.normal + 20 + Theme.spacing.normal
                Repeater {
                    model: [{ key: "name", text: I18n.tr("Tên") }, { key: "date", text: I18n.tr("Ngày sửa") }, { key: "type", text: I18n.tr("Loại") }, { key: "size", text: I18n.tr("Kích thước"), right: true }]
                    delegate: Item {
                        id: head
                        required property var modelData
                        required property int index
                        width: root.cols[index]
                        height: 32
                        z: 4 - index
                        Row {
                            anchors { verticalCenter: parent.verticalCenter; right: head.modelData.right ? parent.right : undefined; rightMargin: Theme.spacing.normal }
                            spacing: 2
                            StyledText { anchors.verticalCenter: parent.verticalCenter; text: head.modelData.text; size: "small"; marquee: false; color: root.sort.key === head.modelData.key ? Theme.colors.m3onSurface : Theme.colors.m3onSurfaceVariant }
                            MaterialIcon { anchors.verticalCenter: parent.verticalCenter; visible: root.sort.key === head.modelData.key; icon: root.sort.desc ? "arrow_downward" : "arrow_upward"; font.pixelSize: 14; color: Theme.colors.m3onSurface }
                        }
                        MouseArea { anchors { fill: parent; rightMargin: 6 } cursorShape: Qt.PointingHandCursor; onClicked: root.sorting(head.modelData.key) }
                        Rectangle { anchors { right: parent.right; verticalCenter: parent.verticalCenter } width: 1; height: 16; color: Theme.colors.m3outlineVariant }
                        MouseArea {
                            property real startX: 0
                            property real startW: 0
                            anchors { right: parent.right; top: parent.top; bottom: parent.bottom; rightMargin: -3 }
                            width: 7
                            cursorShape: Qt.SplitHCursor
                            onPressed: m => { startX = mapToItem(root, m.x, 0).x; startW = head.width; }
                            onPositionChanged: m => {
                                if (!pressed) return;
                                const next = root.cols.slice();
                                next[head.index] = Math.max(48, Math.min(2000, Math.round(startW + mapToItem(root, m.x, 0).x - startX)));
                                root.resized(next);
                            }
                        }
                    }
                }
            }
        }
        delegate: StyledRect {
            id: line
            required property var modelData
            required property int index
            width: listView.width
            height: root.rowH
            radius: Theme.rounding.small
            readonly property var join: FB.joins(root.entries, root.pickedSet, index)
            topLeftRadius: join.up ? 0 : Theme.rounding.small
            topRightRadius: join.up ? 0 : Theme.rounding.small
            bottomLeftRadius: join.down ? 0 : Theme.rounding.small
            bottomRightRadius: join.down ? 0 : Theme.rounding.small
            color: root.pickedSet[line.modelData.p] ? Theme.colors.m3secondaryContainer : "transparent"
            border.width: index === listView.currentIndex && listView.activeFocus && !join.up && !join.down ? 1 : 0
            border.color: Theme.colors.m3outline
            Row {
                anchors { fill: parent; leftMargin: Theme.padding.normal }
                spacing: Theme.spacing.normal
                SysIcon {
                    anchors.verticalCenter: parent.verticalCenter
                    size: 20
                    names: FB.iconNames(line.modelData, root.special)
                    fallback: FB.icon(line.modelData)
                    CloudBadge { anchors { right: parent.right; bottom: parent.bottom; margins: -3 } entry: line.modelData; size: 12 }
                }
                StyledText { anchors.verticalCenter: parent.verticalCenter; width: root.cols[0] - Theme.spacing.normal; text: FB.displayName(line.modelData, root.ext); elide: Text.ElideRight; marquee: false; opacity: line.modelData.h ? 0.6 : 1 }
                StyledText { anchors.verticalCenter: parent.verticalCenter; width: root.cols[1] - Theme.spacing.normal; text: root.dateOf(line.modelData.t); elide: Text.ElideRight; color: Theme.colors.m3onSurfaceVariant; marquee: false }
                StyledText { anchors.verticalCenter: parent.verticalCenter; width: root.cols[2] - Theme.spacing.normal; text: line.modelData.d ? I18n.tr("Thư mục") : root.kinds[line.modelData.m] || line.modelData.m || ""; elide: Text.ElideRight; color: Theme.colors.m3onSurfaceVariant; marquee: false }
                StyledText { anchors.verticalCenter: parent.verticalCenter; width: root.cols[3] - Theme.spacing.normal * 2; horizontalAlignment: Text.AlignRight; text: line.modelData.d ? "" : LS.sizeText(line.modelData.s); color: Theme.colors.m3onSurfaceVariant; marquee: false }
            }
            StateLayer {
                tabStop: false
                anchors.fill: undefined
                anchors { left: parent.left; top: parent.top; bottom: parent.bottom }
                width: Math.min(parent.width, Theme.padding.normal + 20 + Theme.spacing.normal + root.cols.reduce((a, b) => a + b, 0))
                Drag.dragType: Drag.Automatic
                Drag.supportedActions: Qt.CopyAction
                Drag.mimeData: ({ "text/uri-list": O.uriListText(O.dragPaths(line.modelData.p, root.pickState.sel)) })
                Drag.active: lineDrag.active
                Drag.onDragStarted: root.dragging(O.dragPaths(line.modelData.p, root.pickState.sel))
                Drag.onDragFinished: root.dragging([])
                DragHandler { id: lineDrag; target: null }
                acceptedButtons: Qt.LeftButton | Qt.RightButton | Qt.MiddleButton
                onActivated: m => { root.clicked(line.index, m); listView.forceActiveFocus(); if (m.button === Qt.MiddleButton && line.modelData.d) root.open(line.index, true); else if (m.button === Qt.RightButton) root.menu(line.modelData, mapToItem(null, m.x, m.y)); }
                onDoubleClicked: m => { if (m.button === Qt.LeftButton) root.open(line.index, false); }
            }
            EntryDrop { enabled: !!line.modelData.d; dir: line.modelData.p; onTook: (urls, dir) => root.dropped(urls, dir) }
        }
    }

    Item {
        id: boxLayer
        readonly property BoxSelect box: root.grid ? gridBox : listBox
        visible: box.boxing
        x: box.view.x
        y: box.view.y
        width: box.view.width
        height: box.view.height
        clip: true
        Rectangle {
            x: boxLayer.box.box.x - boxLayer.box.view.contentX
            y: boxLayer.box.box.y - boxLayer.box.view.contentY
            width: boxLayer.box.box.width
            height: boxLayer.box.box.height
            color: Qt.alpha(Theme.colors.m3primary, 0.15)
            border.width: 1
            border.color: Theme.colors.m3primary
        }
    }
}
