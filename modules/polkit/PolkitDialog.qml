import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import Quickshell.Wayland
import qs.theme
import qs.services
import qs.components
import "../settings"

PanelWindow {
    id: win

    readonly property bool open: Polkit.active
    readonly property var flow: Polkit.flow
    readonly property string focusedOutput: Niri.focusedOutput ?? ""
    // The screen is chosen when the window opens and kept while it is visible: with
    // focus-follows-mouse, moving to another monitor must not drag an open panel along.
    property string pinnedOutput: ""
    onFocusedOutputChanged: if (!visible) pinnedOutput = focusedOutput
    onVisibleChanged: if (!visible) pinnedOutput = focusedOutput   // refresh on hide (a latch on show moved a shown surface: a binding loop)

    function submit(): void {
        Polkit.submit(pw.text);
        pw.text = "";
    }

    function reset(): void {
        pw.text = "";
        if (open) Qt.callLater(() => pw.forceActiveFocus());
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

    visible: open
    screen: Quickshell.screens.find(s => s.name === (pinnedOutput || focusedOutput)) ?? Quickshell.screens[0]
    color: "transparent"
    WlrLayershell.namespace: "sell-polkit"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    anchors { top: true; bottom: true; left: true; right: true }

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
                    source: win.flow?.iconName ? Quickshell.iconPath(win.flow.iconName, true) : ""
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
                text: win.flow?.message ?? ""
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
            StyledRect {
                Layout.fillWidth: true
                implicitHeight: 48
                radius: Theme.rounding.full
                color: Theme.tint(Theme.colors.m3surfaceContainerHighest)
                border.width: Polkit.error ? 2 : 0
                border.color: Theme.colors.m3error

                TextInput {
                    id: pw
                    anchors.fill: parent
                    anchors.leftMargin: Theme.padding.large
                    anchors.rightMargin: Theme.padding.large
                    verticalAlignment: TextInput.AlignVCenter
                    echoMode: win.flow?.responseVisible ? TextInput.Normal : TextInput.Password
                    color: Theme.colors.m3onSurface
                    font.family: Theme.fontFamily
                    font.pixelSize: Theme.fontSize.larger
                    onAccepted: win.submit()

                }
                StyledText {
                    anchors.fill: parent
                    anchors.leftMargin: Theme.padding.large
                    visible: pw.text === ""
                    text: (win.flow?.inputPrompt ?? "").trim() || I18n.tr("Mật khẩu")
                    color: Theme.colors.m3outline
                }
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
