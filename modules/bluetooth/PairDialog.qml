import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import qs.theme
import qs.services
import qs.components

// Answers BtAgent prompts: confirm passkey, PIN / passkey entry, authorize pairing or a service.
PanelWindow {
    id: win

    readonly property var ev: BtAgent.pending
    readonly property bool open: BtAgent.active
    readonly property bool entry: ev?.kind === "pin" || ev?.kind === "passkey"
    readonly property string focusedOutput: Niri.focusedOutput ?? ""
    // The screen is chosen when the window opens and kept while it is visible: with
    // focus-follows-mouse, moving to another monitor must not drag an open panel along.
    property string pinnedOutput: ""
    onFocusedOutputChanged: if (!visible) pinnedOutput = focusedOutput
    onVisibleChanged: if (!visible) pinnedOutput = focusedOutput   // refresh on hide (a latch on show moved a shown surface: a binding loop)
    property bool invalid: false
    // Guard against a keystroke/click meant for another window landing on an unsolicited
    // request: buttons and Enter work only after a short delay.
    property bool armed: false
    Timer { id: arm; interval: 700; onTriggered: win.armed = true }

    function accept(): void {
        if (!armed) return;
        if (entry) {
            invalid = !BtAgent.respond(code.text);
            if (!invalid) code.text = "";
        } else {
            BtAgent.respond(true);
        }
    }
    function reject(): void {
        code.text = "";
        invalid = false;
        BtAgent.reject();
    }

    onEvChanged: {
        armed = false;
        if (ev) arm.restart();
        code.text = "";
        invalid = false;
        if (open && entry) Qt.callLater(() => code.forceActiveFocus());
    }
    onOpenChanged: if (open) { ShellState.close(); Sounds.play("notification"); }

    Shortcut { sequence: "Escape"; enabled: win.open; onActivated: win.reject() }
    // Enter only for the passkey comparison; authorize/service need an explicit click.
    Shortcut { sequence: "Return"; enabled: win.open && win.armed && win.ev?.kind === "confirm"; onActivated: win.accept() }

    visible: open
    screen: Quickshell.screens.find(s => s.name === (pinnedOutput || focusedOutput)) ?? Quickshell.screens[0]
    color: "transparent"
    WlrLayershell.namespace: "sell-btpair"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    anchors { top: true; bottom: true; left: true; right: true }

    Rectangle { anchors.fill: parent; color: Theme.colors.m3scrim; opacity: 0.5 }

    StyledRect {
        anchors.centerIn: parent
        width: 420
        height: col.implicitHeight + Theme.padding.extraLarge * 2
        radius: Theme.rounding.extraLarge
        color: Theme.tint(Theme.colors.m3surfaceContainerHigh)

        ColumnLayout {
            id: col
            anchors.fill: parent
            anchors.margins: Theme.padding.extraLarge
            spacing: Theme.spacing.normal

            RowLayout {
                spacing: Theme.spacing.normal
                MaterialIcon { icon: "bluetooth"; fill: 1; font.pixelSize: 36; color: Theme.colors.m3primary }
                ColumnLayout {
                    spacing: 0
                    StyledText { text: I18n.tr("Ghép đôi Bluetooth"); size: "large"; font.weight: Font.DemiBold }
                    StyledText { text: win.open ? BtAgent.deviceName() : ""; color: Theme.colors.m3onSurfaceVariant }
                }
            }
            StyledText {
                Layout.fillWidth: true
                wrapMode: Text.Wrap
                elide: Text.ElideNone
                text: {
                    switch (win.ev?.kind) {
                    case "confirm": return I18n.tr("Kiểm tra mã dưới đây có trùng với mã trên thiết bị không:");
                    case "display": return I18n.tr("Nhập mã này trên thiết bị:");
                    case "pin": return I18n.tr("Nhập mã PIN của thiết bị (thường là 0000 hoặc 1234):");
                    case "passkey": return I18n.tr("Nhập mã số hiển thị trên thiết bị:");
                    case "authorize": return I18n.tr("Thiết bị muốn ghép đôi với máy này. Cho phép?");
                    case "service": return I18n.tr("Thiết bị muốn dùng một dịch vụ (") + (win.ev.service ?? "") + I18n.tr("). Cho phép?");
                    default: return "";
                    }
                }
            }
            StyledText {
                visible: win.ev?.kind === "confirm" || win.ev?.kind === "display"
                Layout.alignment: Qt.AlignHCenter
                text: win.ev?.passkey ?? win.ev?.code ?? ""
                font.pixelSize: Theme.fontSize.extraLarge
                font.weight: Font.Bold
                font.letterSpacing: 4
                color: Theme.colors.m3primary
            }
            StyledRect {
                visible: win.entry
                Layout.fillWidth: true
                implicitHeight: 48
                radius: Theme.rounding.full
                color: Theme.tint(Theme.colors.m3surfaceContainerHighest)
                border.width: win.invalid ? 2 : 0
                border.color: Theme.colors.m3error
                TextInput {
                    id: code
                    anchors.fill: parent
                    anchors.leftMargin: Theme.padding.large
                    anchors.rightMargin: Theme.padding.large
                    verticalAlignment: TextInput.AlignVCenter
                    color: Theme.colors.m3onSurface
                    font.family: Theme.fontFamily
                    font.pixelSize: Theme.fontSize.larger
                    maximumLength: win.ev?.kind === "passkey" ? 6 : 16
                    inputMethodHints: win.ev?.kind === "passkey" ? Qt.ImhDigitsOnly : Qt.ImhNone
                    onAccepted: win.accept()
                    onTextChanged: win.invalid = false
                }
            }
            StyledText {
                visible: win.invalid
                text: win.ev?.kind === "passkey" ? I18n.tr("Mã phải là số từ 0 đến 999999") : I18n.tr("Mã không hợp lệ")
                color: Theme.colors.m3error
            }
            RowLayout {
                Layout.alignment: Qt.AlignRight
                spacing: Theme.spacing.small
                Chip { visible: win.ev?.kind !== "display"; text: win.entry ? I18n.tr("Huỷ") : I18n.tr("Từ chối"); onClicked: win.reject() }
                Chip {
                    selected: true
                    opacity: win.armed ? 1 : 0.4
                    text: win.ev?.kind === "display" ? I18n.tr("Xong") : win.ev?.kind === "confirm" ? I18n.tr("Trùng khớp") : win.entry ? I18n.tr("Ghép đôi") : I18n.tr("Cho phép")
                    onClicked: win.accept()
                }
            }
        }
    }
}
