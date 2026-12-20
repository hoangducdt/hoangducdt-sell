import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import qs.theme
import qs.services
import qs.components
import "../../lib/games.js" as GamesL

// 6.151: couch mode (services/Couch.qml) — full screen on the Overlay layer of the focused screen: the quick
// tiles (2 rows of 4), then the installed games with their covers. Gamepad: D-pad / left stick move, A runs,
// B goes back, Start / Guide close; the keyboard too (arrows, Enter, Esc). Big text, readable from the sofa.
PanelWindow {
    id: win

    visible: Couch.open
    // (the screen latched while shown, taken again once hidden: a PanelWindow whose screen changes while
    // shown breaks Qt 6.12's rule — a segfault, audit 11 R3#6; as modules/osd/Osd.qml)
    readonly property string followOutput: Niri.focusedOutput ?? ""
    property string pinnedOutput: followOutput
    onFollowOutputChanged: if (!visible) pinnedOutput = followOutput
    onVisibleChanged: if (!visible) pinnedOutput = followOutput
    screen: Quickshell.screens.find(s => s.name === (pinnedOutput || followOutput)) ?? Quickshell.screens[0]
    color: Qt.alpha(Theme.colors.m3surface, 0.94)
    WlrLayershell.namespace: "sell-couch"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: Couch.open ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    anchors { top: true; bottom: true; left: true; right: true }

    Item {
        anchors.fill: parent
        focus: Couch.open
        Keys.onPressed: e => {
            const k = { [Qt.Key_Up]: "up", [Qt.Key_Down]: "down", [Qt.Key_Left]: "left", [Qt.Key_Right]: "right",
                        [Qt.Key_Return]: "select", [Qt.Key_Enter]: "select", [Qt.Key_Space]: "select",
                        [Qt.Key_Escape]: "back", [Qt.Key_Backspace]: "back" }[e.key];
            if (k) { Couch.nav(k); e.accepted = true; }
        }
    }

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: Math.max(32, win.width * 0.04)
        spacing: Theme.spacing.large

        RowLayout {
            Layout.fillWidth: true
            MaterialIcon { icon: "weekend"; font.pixelSize: 40; color: Theme.colors.m3primary }
            StyledText { text: I18n.tr("Chế độ sofa"); font.pixelSize: 36; font.weight: Font.Bold }
            Item { Layout.fillWidth: true }
            StyledText {
                id: clock
                property date now: new Date()
                Timer { interval: 10000; repeat: true; running: Couch.open; triggeredOnStart: true; onTriggered: clock.now = new Date() }
                text: Qt.formatTime(now, "hh:mm")
                font.pixelSize: 36; font.weight: Font.Bold
            }
        }
        StyledText {
            text: I18n.tr("A: chọn · B: lùi · Start: thoát · D-pad / cần trái: di chuyển")
            color: Theme.colors.m3onSurfaceVariant; font.pixelSize: 18
        }

        GridView {
            id: grid
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            interactive: false
            cellWidth: width / Couch.cols
            cellHeight: Math.round(cellWidth * 0.6)
            model: Couch.count
            currentIndex: Couch.index
            highlightFollowsCurrentItem: false
            onCurrentIndexChanged: positionViewAtIndex(currentIndex, GridView.Contain)
            delegate: Item {
                id: cell
                required property int index
                readonly property bool isGame: index >= Couch.quick.length
                readonly property var tile: isGame ? Couch.games[index - Couch.quick.length] : Couch.quick[index]
                readonly property bool sel: index === Couch.index
                readonly property bool armed: !isGame && Couch.armed === tile?.id
                width: grid.cellWidth; height: grid.cellHeight
                StyledRect {
                    anchors.fill: parent
                    anchors.margins: 10
                    radius: Theme.rounding.large
                    clip: true
                    color: cell.armed ? Theme.colors.m3errorContainer : cell.sel ? Theme.colors.m3primaryContainer : Theme.colors.m3surfaceContainerHigh
                    border.width: cell.sel ? 4 : 0
                    border.color: cell.armed ? Theme.colors.m3error : Theme.colors.m3primary
                    scale: cell.sel ? 1.0 : 0.95
                    Behavior on scale { Anim { kind: "fastSpatial" } }

                    Image {
                        anchors.fill: parent
                        visible: cell.isGame && !!cell.tile?.cover
                        source: visible ? "file://" + cell.tile.cover : ""
                        fillMode: Image.PreserveAspectCrop
                        asynchronous: true
                        sourceSize.width: 480
                    }
                    Rectangle {   // (the title stays readable over the cover)
                        visible: cell.isGame
                        anchors { left: parent.left; right: parent.right; bottom: parent.bottom }
                        height: gameTitle.implicitHeight + 20
                        color: Qt.alpha("#000000", 0.6)
                        StyledText {
                            id: gameTitle
                            anchors { left: parent.left; right: parent.right; verticalCenter: parent.verticalCenter; margins: 12 }
                            elide: Text.ElideRight
                            color: "#ffffff"; font.pixelSize: 20; font.weight: Font.DemiBold
                            text: {
                                const t = cell.tile, pt = GamesL.playtime(t?.minutes);
                                return (t?.title ?? "") + (pt ? "  ·  " + (pt.unit === "h" ? I18n.tr("%1 giờ").arg(pt.n) : I18n.tr("%1 phút").arg(pt.n)) : "");
                            }
                        }
                    }
                    ColumnLayout {
                        visible: !cell.isGame
                        anchors.centerIn: parent
                        spacing: 8
                        MaterialIcon {
                            Layout.alignment: Qt.AlignHCenter
                            icon: cell.tile?.icon ?? ""
                            font.pixelSize: 56
                            color: cell.armed ? Theme.colors.m3onErrorContainer : cell.sel ? Theme.colors.m3onPrimaryContainer : Theme.colors.m3onSurface
                        }
                        StyledText {
                            Layout.alignment: Qt.AlignHCenter
                            text: cell.armed ? I18n.tr("Nhấn A lần nữa") : I18n.tr(cell.tile?.label ?? "")
                            font.pixelSize: 22; font.weight: Font.DemiBold
                            color: cell.armed ? Theme.colors.m3onErrorContainer : cell.sel ? Theme.colors.m3onPrimaryContainer : Theme.colors.m3onSurface
                        }
                    }
                }
            }
        }
        StyledText {
            visible: Games.loaded && !Couch.games.length
            text: I18n.tr("Không thấy game nào đã cài")
            color: Theme.colors.m3onSurfaceVariant; font.pixelSize: 20
        }
    }
}
