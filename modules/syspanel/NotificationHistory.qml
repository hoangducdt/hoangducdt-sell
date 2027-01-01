import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import qs.theme
import qs.services
import qs.components
import "../../lib/notifs.js" as N

ColumnLayout {
    id: histRoot
    spacing: Theme.spacing.small

    RowLayout {
        Layout.fillWidth: true
        StyledText { text: I18n.tr("Thông báo"); size: "larger"; font.weight: Font.DemiBold; Layout.fillWidth: true }
        IconButton { icon: Notifs.dnd ? "notifications_off" : "notifications_active"; tooltip: I18n.tr("Không làm phiền"); toggled: Notifs.dnd; padding: 4; onClicked: Notifs.toggleDnd("list") }
        IconButton { icon: "clear_all"; padding: 4; tooltip: I18n.tr("Xoá lịch sử và đóng mọi thông báo"); confirm: I18n.tr("Bấm lần nữa để xoá"); onClicked: Notifs.clear() }
    }
    StyledRect {
        visible: Notifs.silenced
        Layout.fillWidth: true
        implicitHeight: dndRow.implicitHeight + Theme.padding.normal * 2
        radius: Theme.rounding.normal
        color: Theme.tint(Theme.colors.m3secondaryContainer)
        RowLayout {
            id: dndRow
            anchors { left: parent.left; right: parent.right; verticalCenter: parent.verticalCenter; margins: Theme.padding.normal }
            spacing: Theme.spacing.normal
            ColumnLayout {
                Layout.fillWidth: true
                spacing: 0
                StyledText { Layout.fillWidth: true; wrapMode: Text.Wrap; font.weight: Font.DemiBold; color: Theme.colors.m3onSecondaryContainer; text: Notifs.dnd ? I18n.tr("Không làm phiền đang bật") : Notifs.quietTexts.join("\n") }
                StyledText {
                    Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSecondaryContainer
                    visible: text !== ""
                    text: !Notifs.dnd ? I18n.tr("Thông báo mới vẫn vào danh sách này") : Notifs.dndFrom === "" || !(Notifs.dndSince > 0) ? "" : I18n.tr("Bật từ %1: %2").replace("%1", Qt.formatDateTime(new Date(Notifs.dndSince), "HH:mm dd/MM")).replace("%2", I18n.tr(Notifs.dndFrom))
                }
            }
            Chip { selected: true; text: Notifs.dnd ? I18n.tr("Tắt") : I18n.tr("Vẫn hiện thông báo"); onClicked: Notifs.dnd ? Notifs.toggleDnd("list") : Notifs.showAnyway() }
        }
    }
    StyledText {
        visible: Notifs.history.length === 0
        Layout.alignment: Qt.AlignHCenter
        Layout.topMargin: Theme.spacing.large
        Layout.bottomMargin: Theme.spacing.large
        text: I18n.tr("Không có thông báo")
        color: Theme.colors.m3onSurfaceVariant
    }

    property var expanded: ({})
    readonly property var groups: N.groupByApp(Notifs.history)

    readonly property var navIds: N.navIds(groups, expanded)
    property var sel: null
    property int selIndex: 0
    readonly property bool keys: visible && Notifs.history.length > 0
    function nav(key: string): void {
        sel = N.navMove(navIds, sel, key, selIndex);
        selIndex = Math.max(0, navIds.indexOf(sel));
    }
    onNavIdsChanged: if (sel !== null && navIds.indexOf(sel) < 0) nav("")
    onVisibleChanged: { sel = null; clearArmed = false; }
    function selGroup(): var { return groups.find(g => g.items.some(it => it.id === sel)) ?? null; }
    Shortcut { enabled: histRoot.keys; sequence: "Down"; onActivated: histRoot.nav("down") }
    Shortcut { enabled: histRoot.keys; sequence: "Up"; onActivated: histRoot.nav("up") }
    Shortcut { enabled: histRoot.keys; sequence: "Home"; onActivated: histRoot.nav("home") }
    Shortcut { enabled: histRoot.keys; sequence: "End"; onActivated: histRoot.nav("end") }
    Shortcut { enabled: histRoot.keys && histRoot.sel !== null; sequences: ["Return", "Enter"]; onActivated: Notifs.activate(histRoot.sel) }
    Shortcut { enabled: histRoot.keys && histRoot.sel !== null; sequence: "Delete"; onActivated: Notifs.removeHistory(histRoot.sel) }
    property bool clearArmed: false
    onClearArmedChanged: if (clearArmed) disarm.restart()
    Timer { id: disarm; interval: 3000; onTriggered: histRoot.clearArmed = false }
    Shortcut { enabled: histRoot.keys; sequence: "Shift+Delete"; onActivated: { if (histRoot.clearArmed) { histRoot.clearArmed = false; Notifs.clear(); } else histRoot.clearArmed = true; } }
    Shortcut { enabled: histRoot.keys && histRoot.sel !== null; sequence: "Ctrl+Delete"; onActivated: { const g = histRoot.selGroup(); if (g) for (const it of g.items) Notifs.removeHistory(it.id); } }
    Shortcut { enabled: histRoot.keys && histRoot.sel !== null; sequence: "C"; onActivated: Notifs.copyCode(histRoot.sel) }
    Instantiator {
        model: 9
        delegate: Shortcut {
            required property int index
            enabled: histRoot.keys && histRoot.sel !== null
            sequence: String(index + 1)
            onActivated: Notifs.invokeAction(histRoot.sel, index + 1)
        }
    }
    Shortcut {
        enabled: histRoot.keys && histRoot.sel !== null; sequence: "Space"
        onActivated: { const g = histRoot.selGroup(); if (!g || g.items.length < 2) return; const e = Object.assign({}, histRoot.expanded); e[g.key] = !e[g.key]; histRoot.expanded = e; }
    }
    StyledText {
        visible: histRoot.keys
        Layout.fillWidth: true
        text: histRoot.clearArmed ? I18n.tr("Nhấn Shift+Delete lần nữa để xoá hết")
            : I18n.tr("↑ ↓ chọn · Enter mở · 1–9 nút · Delete xoá · Ctrl+Delete xoá nhóm · C chép mã · Space mở nhóm")
        size: "small"
        color: histRoot.clearArmed ? Theme.colors.m3error : Theme.colors.m3outline
        elide: Text.ElideRight
    }

    Repeater {
        model: histRoot.groups.slice(0, 12)
        ColumnLayout {
            id: grp
            required property var modelData
            readonly property bool open: !!histRoot.expanded[modelData.key]
            Layout.fillWidth: true
            spacing: 4
            RowLayout {
                Layout.fillWidth: true
                Layout.topMargin: 4
                MaterialIcon { visible: grp.modelData.phone; icon: "smartphone"; font.pixelSize: 16; color: Theme.colors.m3primary }
                StyledText { Layout.fillWidth: true; text: grp.modelData.phone ? grp.modelData.app : I18n.tr(grp.modelData.app); size: "small"; font.weight: Font.Bold; color: Theme.colors.m3primary }
                StyledText { visible: grp.modelData.items.length > 1; text: grp.modelData.items.length; size: "small"; color: Theme.colors.m3onSurfaceVariant }
                IconButton {
                    visible: grp.modelData.items.length > 1
                    icon: grp.open ? "expand_less" : "expand_more"; padding: 0
                    onClicked: { const e = Object.assign({}, histRoot.expanded); e[grp.modelData.key] = !grp.open; histRoot.expanded = e; }
                }
                Item {
                    id: mute
                    readonly property int idx: Notifs.appMuteRule(grp.modelData.muteApp, Notifs.rules)
                    readonly property int minsLeft: idx >= 0 ? Notifs.minutesLeft(Notifs.activeRules(Notifs.rules)[idx]) : 0
                    visible: false
                }
                StyledText {
                    visible: mute.idx >= 0
                    text: mute.minsLeft > 0 ? I18n.tr("Đã tắt tiếng · còn %1 phút").replace("%1", mute.minsLeft) : I18n.tr("Đã tắt tiếng")
                    size: "small"; color: Theme.colors.m3onSurfaceVariant
                }
                IconButton {
                    readonly property var look: N.muteButton(mute.idx >= 0)
                    icon: look.icon; tooltip: I18n.tr(look.tip); toggled: mute.idx >= 0; padding: 0
                    onClicked: Notifs.toggleMuteFor(grp.modelData.muteApp, 60)
                }
                IconButton { icon: "close"; padding: 0; onClicked: { for (const it of grp.modelData.items) Notifs.removeHistory(it.id); } }
            }
            Flickable {
                id: flick
                Layout.fillWidth: true
                Layout.preferredHeight: Math.min(rowsCol.implicitHeight, 420)
                contentHeight: rowsCol.implicitHeight
                interactive: contentHeight > height
                clip: true
                boundsBehavior: Flickable.StopAtBounds
                function reveal(it: Item): void {
                    const y = it.mapToItem(rowsCol, 0, 0).y;
                    if (y < contentY) contentY = y;
                    else if (y + it.height > contentY + height) contentY = Math.min(contentHeight - height, y + it.height - height);
                }
                ColumnLayout {
                    id: rowsCol
                    width: flick.width
                    spacing: 4
                    Repeater {
                        model: N.groupRows(grp.modelData, grp.open)
                        ColumnLayout {
                            id: row
                            required property var modelData
                            Layout.fillWidth: true
                            spacing: 0
                            RowLayout {
                                visible: row.modelData.kind === "topic"
                                Layout.fillWidth: true
                                Layout.topMargin: 2
                                Layout.leftMargin: Theme.padding.small
                                StyledText { Layout.fillWidth: true; text: row.modelData.title ?? ""; size: "small"; font.weight: Font.DemiBold; color: Theme.colors.m3onSurfaceVariant; elide: Text.ElideRight }
                                StyledText { text: (row.modelData.ids ?? []).length; size: "small"; color: Theme.colors.m3outline }
                                IconButton { icon: "close"; padding: 0; tooltip: I18n.tr("Xoá chủ đề này"); onClicked: { for (const id of row.modelData.ids) Notifs.removeHistory(id); } }
                            }
                            StyledRect {
                                id: item
                                readonly property var modelData: row.modelData.item ?? ({})
                                visible: row.modelData.kind === "item"
                                Layout.fillWidth: true
                                implicitHeight: Math.max(28, col.implicitHeight) + Theme.padding.normal * 2
                                radius: Theme.rounding.normal
                                color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
                                readonly property bool chosen: visible && histRoot.sel === modelData.id
                                onChosenChanged: if (chosen) Qt.callLater(flick.reveal, item)
                                border.width: chosen ? 2 : 0
                                border.color: Theme.colors.m3primary

                                RowLayout {
                                    anchors.fill: parent
                                    anchors.margins: Theme.padding.normal
                                    spacing: Theme.spacing.normal

                                    NotifIcon {
                                        Layout.alignment: Qt.AlignTop
                                        size: 28
                                        source: Notifs.iconOf(item.modelData.image?.startsWith("image://") && !item.modelData.image.startsWith("image://icon/") ? "" : item.modelData.image ?? "",
                                                              item.modelData.appIcon ?? "", item.modelData.desktopEntry ?? "")
                                    }
                                    ColumnLayout {
                                        id: col
                                        Layout.fillWidth: true
                                        spacing: 2
                                        RowLayout {
                                            Layout.fillWidth: true
                                            StyledText { Layout.fillWidth: true; text: item.modelData.summary || item.modelData.appName || ""; font.weight: Font.DemiBold }
                                            StyledText { text: Theme.fmtTime(new Date(item.modelData.time), false); size: "small"; color: Theme.colors.m3onSurfaceVariant }
                                        }
                                        StyledText {
                                            Layout.fillWidth: true
                                            visible: text !== ""
                                            text: (item.modelData.body ?? "").replace(/<[^>]*>/g, "")
                                            wrapMode: Text.Wrap
                                            maximumLineCount: 3
                                            size: "small"
                                            color: Theme.colors.m3onSurfaceVariant
                                        }
                                        StyledRect {
                                            Layout.fillWidth: true
                                            visible: (item.modelData.progress ?? -1) >= 0 && item.modelData.progress < 100
                                            implicitHeight: 4; radius: 2
                                            color: Theme.colors.m3surfaceContainerHighest
                                            StyledRect { width: parent.width * Math.max(0, item.modelData.progress ?? 0) / 100; height: parent.height; radius: 2; color: Theme.colors.m3primary }
                                        }
                                    }
                                    IconButton {
                                        readonly property string otp: N.otpCode(item.modelData.summary ?? "", item.modelData.body ?? "")
                                        visible: otp !== ""
                                        Layout.alignment: Qt.AlignTop; icon: "content_copy"; padding: 0
                                        tooltip: I18n.tr("Chép mã ") + otp
                                        onClicked: Clipboard.copySecret(otp)
                                    }
                                    IconButton { Layout.alignment: Qt.AlignTop; icon: "close"; padding: 0; onClicked: Notifs.removeHistory(item.modelData.id) }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
