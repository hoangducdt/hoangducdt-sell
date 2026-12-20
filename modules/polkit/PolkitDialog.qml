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

DrawerWindow {
    id: win

    open: Polkit.active
    readonly property var flow: Polkit.flow

    function submit(): void {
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

    // Sequential requests change `flow` without toggling `open`: reset for each.
    onFlowChanged: reset()
    onOpenChanged: {
        if (open) ShellState.close(); // don't compete with other exclusive overlays
        reset();
    }

    Shortcut { sequence: "Escape"; enabled: win.open; onActivated: win.cancel() }
    // a request left unanswered: cancelled after 5 minutes with nothing typed, as with Escape — it kept the
    // window over the screen and the caret blinking for ever (audit 11 R5#4)
    Timer {
        id: idle
        interval: 300000   // (5 minutes)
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
                text: Rv.reveal(win.flow?.message ?? "").text   // (pkexec puts the caller's program in it: audit 10 R1#6)
                wrapMode: Text.Wrap
                elide: Text.ElideNone
            }
            // Several admin identities (e.g. multiple wheel users): choose who authenticates.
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
            // Non-error PAM messages (e.g. "touch the fingerprint sensor").
            StyledText {
                visible: !!win.flow?.supplementaryMessage && !win.flow?.supplementaryIsError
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
            InputPill {
                id: pw
                Layout.fillWidth: true
                error: !!Polkit.error
                password: !win.flow?.responseVisible
                placeholder: (win.flow?.inputPrompt ?? "").trim() || I18n.tr("Mật khẩu")
                onAccepted: win.submit()
                onTextChanged: idle.restart()
            }
            StyledText {
                visible: Polkit.error !== ""
                Layout.fillWidth: true
                text: Polkit.error
                color: Theme.colors.m3error
                wrapMode: Text.Wrap
            }
            RowLayout {
                Layout.alignment: Qt.AlignRight
                spacing: Theme.spacing.small
                Chip { text: I18n.tr("Huỷ"); onClicked: win.cancel() }
                Chip { text: I18n.tr("Xác thực"); selected: true; onClicked: win.submit() }
            }
        }
    }
}
