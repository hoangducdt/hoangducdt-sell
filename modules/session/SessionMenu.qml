import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components
import "../../lib/session.js" as Confirm

// Power menu. First click/Enter arms an action, the second confirms (no accidental shutdowns).
DrawerWindow {
    id: win

    open: ShellState.openPanel === "session"
    property int selected: 0
    property var confirm: Confirm.initial()
    // 6.13: "More" swaps in the extra actions (hibernate, UEFI, boot entries); "Back" returns
    property bool more: false
    readonly property var items: more ? Session.extra.concat([{ id: "back", label: I18n.tr("Quay lại"), icon: "arrow_back" }])
        : Session.actions.concat(Session.extra.length ? [{ id: "more", label: I18n.tr("Thêm"), icon: "more_horiz" }] : [])
    readonly property string armed: confirm.armed

    function close(): void { ShellState.close(); }
    function disarmNow(): void { confirm = Confirm.initial(); }
    // isAutoRepeat: held keys never arm/confirm; a confirm needs ≥500 ms after arming.
    function press(i: int, isAutoRepeat: bool): void {
        selected = i;
        const id = items[i]?.id ?? "";
        if (id === "more" || id === "back") {   // (no confirm: they only change the list)
            if (isAutoRepeat) return;
            more = id === "more";
            selected = 0;
            disarmNow();
            return;
        }
        const r = Confirm.press(confirm, id, Date.now(), isAutoRepeat);
        confirm = r.state;
        if (r.action) {
            close();
            Session.run(r.action);
        } else if (armed) {
            disarm.restart();
        }
    }

    onOpenChanged: { disarmNow(); selected = 0; more = false; if (open) { Session.refreshExtra(); Qt.callLater(() => keys.forceActiveFocus()); } }

    visible: open || row.shown
    layerNamespace: "sell-session"

    Timer { id: disarm; interval: Confirm.ARM_TIMEOUT; onTriggered: win.disarmNow() }

    Rectangle {
        anchors.fill: parent
        color: Theme.colors.m3scrim
        opacity: win.open ? 0.55 : 0
        Behavior on opacity { Anim { kind: "effects" } }
        MouseArea { anchors.fill: parent; onClicked: win.close() }
    }

    Item {
        id: keys
        focus: true
        Keys.onPressed: e => {
            if (e.key === Qt.Key_Escape) win.close();
            else if (e.key === Qt.Key_Left || e.key === Qt.Key_Up) { win.selected = (win.selected + win.items.length - 1) % win.items.length; win.disarmNow(); }
            else if (e.key === Qt.Key_Right || e.key === Qt.Key_Down || e.key === Qt.Key_Tab) { win.selected = (win.selected + 1) % win.items.length; win.disarmNow(); }
            else if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter || e.key === Qt.Key_Space) win.press(win.selected, e.isAutoRepeat);
            else return;
            e.accepted = true;
        }
    }

    EdgePanel {
        id: row
        edges: ["right"]
        open: win.open
        panelWidth: 150
        panelHeight: col.implicitHeight + Theme.padding.large * 2

        ColumnLayout {
            id: col
            anchors.fill: parent
            spacing: Theme.spacing.normal

            Repeater {
                model: win.items

                StyledRect {
                    id: btn
                    required property var modelData
                    required property int index
                    readonly property bool sel: win.selected === index
                    readonly property bool isArmed: win.armed === modelData.id

                    Layout.alignment: Qt.AlignHCenter
                    implicitWidth: 110
                    implicitHeight: 110
                    radius: sel ? Theme.rounding.extraLarge : Theme.rounding.full
                    color: isArmed ? Theme.colors.m3error : sel ? Theme.colors.m3primary : Theme.tint(Theme.colors.m3surfaceContainerHigh)
                    Behavior on radius { Anim { kind: "fastSpatial" } }

                    ColumnLayout {
                        anchors.centerIn: parent
                        spacing: Theme.spacing.small
                        MaterialIcon {
                            Layout.alignment: Qt.AlignHCenter
                            icon: btn.modelData.icon
                            fill: btn.sel ? 1 : 0
                            font.pixelSize: 36
                            color: btn.isArmed ? Theme.colors.m3onError : btn.sel ? Theme.colors.m3onPrimary : Theme.colors.m3onSurface
                        }
                        StyledText {
                            Layout.alignment: Qt.AlignHCenter
                            text: btn.isArmed ? I18n.tr("Bấm lần nữa") : btn.modelData.label
                            size: "small"
                            color: btn.isArmed ? Theme.colors.m3onError : btn.sel ? Theme.colors.m3onPrimary : Theme.colors.m3onSurface
                        }
                    }
                    StateLayer {
                        radius: btn.radius
                        onActivated: win.press(btn.index, false)
                    }
                    HoverHandler { onHoveredChanged: if (hovered && win.selected !== btn.index) { win.selected = btn.index; win.disarmNow(); } }
                }
            }
        }
    }
}
