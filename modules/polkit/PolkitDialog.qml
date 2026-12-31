import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import Quickshell.Wayland
import qs.theme
import qs.services
import qs.components
import "../settings"
import "../../lib/reveal.js" as Rv
import "../../lib/polkit.js" as P

DrawerWindow {
    id: win

    open: Polkit.active
    readonly property var flow: Polkit.flow
    readonly property int locked: P.lockedMinutes(flow?.supplementaryMessage)

    function submit(): void {
        if (locked >= 0) return;
        Polkit.submit(pw.text);
        pw.text = "";
    }

    function reset(): void {
        pw.text = "";
        idle.restart();
        if (open) Qt.callLater(() => pw.field.forceActiveFocus());
    }
    function cancel(): void {
        pw.text = "";
        Polkit.cancel();
    }

    onFlowChanged: reset()
    onOpenChanged: {
        if (open) ShellState.close();
        reset();
    }

    Shortcut { sequence: "Escape"; enabled: win.open; onActivated: win.cancel() }
    Timer {
        id: idle
        interval: 300000
        running: win.open
        onTriggered: win.cancel()
    }

    layerNamespace: "sell-polkit"
    WlrLayershell.layer: WlrLayer.Overlay

    Rectangle { anchors.fill: parent; color: Theme.colors.m3scrim; opacity: 0.5 }

    StyledRect {
        anchors.centerIn: parent
        width: 440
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
                IconImage {
                    implicitSize: 40
                    visible: !!win.flow?.iconName
                    source: win.flow?.iconName ? Icons.path(win.flow.iconName, true) : ""
                }
                MaterialIcon {
                    visible: !win.flow?.iconName
                    icon: "admin_panel_settings"
                    fill: 1
                    font.pixelSize: 36
                    color: Theme.colors.m3primary
                }
                StyledText { text: I18n.tr("Yêu cầu xác thực"); size: "large"; font.weight: Font.DemiBold }
            }
            StyledText {
                Layout.fillWidth: true
                text: Rv.reveal(win.flow?.message ?? "").text
                wrapMode: Text.Wrap
                elide: Text.ElideNone
            }
            RowLayout {
                visible: (win.flow?.identities?.length ?? 0) > 1
                Layout.fillWidth: true
                spacing: Theme.spacing.normal
                StyledText { text: I18n.tr("Xác thực bằng"); color: Theme.colors.m3onSurfaceVariant }
                StyledCombo {
                    Layout.fillWidth: true
                    readonly property var ids: win.flow?.identities ?? []
                    model: ids.map(i => String(i?.displayName || i?.name || ("uid " + (i?.id ?? "?"))))
                    currentIndex: Math.max(0, ids.indexOf(win.flow?.selectedIdentity))
                    onActivated: i => { if (win.flow && ids[i]) win.flow.selectedIdentity = ids[i]; win.reset(); }
                }
            }
            StyledText {
                visible: win.locked < 0 && !!win.flow?.supplementaryMessage && !win.flow?.supplementaryIsError
                Layout.fillWidth: true
                text: win.flow?.supplementaryMessage ?? ""
                color: Theme.colors.m3primary
                wrapMode: Text.Wrap
            }
            StyledText {
                Layout.fillWidth: true
                text: win.flow?.actionId ?? ""
                size: "small"
                color: Theme.colors.m3outline
            }
            StyledText {
                visible: win.locked >= 0
                Layout.fillWidth: true
                text: (win.locked > 0 ? I18n.tr("Mật khẩu đang bị khoá tạm vì sai nhiều lần. Thử lại sau %1 phút.").replace("%1", win.locked)
                                      : I18n.tr("Mật khẩu đang bị khoá tạm vì sai nhiều lần. Thử lại sau ít phút."))
                      + " " + I18n.tr("Bấm Huỷ cũng bị hệ thống tính là một lần sai.")
                color: Theme.colors.m3error
                wrapMode: Text.Wrap
                elide: Text.ElideNone
            }
            InputPill {
                id: pw
                visible: win.locked < 0
                Layout.fillWidth: true
                error: !!Polkit.error
                password: !win.flow?.responseVisible
                placeholder: (win.flow?.inputPrompt ?? "").trim() || I18n.tr("Mật khẩu")
                onAccepted: win.submit()
                onTextChanged: idle.restart()
            }
            StyledText {
                visible: win.locked < 0 && Polkit.error !== ""
                Layout.fillWidth: true
                text: Polkit.error
                color: Theme.colors.m3error
                wrapMode: Text.Wrap
            }
            RowLayout {
                Layout.alignment: Qt.AlignRight
                spacing: Theme.spacing.small
                Chip { text: win.locked < 0 ? I18n.tr("Huỷ") : I18n.tr("Đóng"); onClicked: win.cancel() }
                Chip { visible: win.locked < 0; text: I18n.tr("Xác thực"); selected: true; onClicked: win.submit() }
            }
        }
    }
}
