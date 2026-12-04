import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import Quickshell.Wayland._BackgroundEffect
import qs.config
import qs.theme
import qs.services
import qs.components
import "../dashboard"

// Left drawer with small tools: calculator, notes, timer, system usage, sketch pad.
PanelWindow {
    id: win
    // on this screen's bar edge (a vertical bar: out of its side)
    readonly property var place: Theme.panelPlaceFor(screen.name, "start", false)

    readonly property bool open: ShellState.openPanel === "quickactions"
    readonly property string focusedOutput: Niri.focusedOutput ?? ""
    // The screen is chosen when the window opens and kept while it is visible: with
    // focus-follows-mouse, moving to another monitor must not drag an open panel along.
    property string pinnedOutput: ""
    onFocusedOutputChanged: if (!visible) pinnedOutput = focusedOutput
    onVisibleChanged: if (!visible) pinnedOutput = focusedOutput   // refresh on hide (a latch on show moved a shown surface: a binding loop)
    property int tab: 0
    property bool power: PowerTimer.active   // the Timer tab: countdown, or the power timer (shut down / sleep…)
    readonly property var tabs: [
        { label: I18n.tr("Máy tính"), icon: "calculate" }, { label: I18n.tr("Ghi chú"), icon: "sticky_note_2" },
        { label: I18n.tr("Hẹn giờ"), icon: "timer" }, { label: I18n.tr("Tài nguyên"), icon: "monitoring" }, { label: I18n.tr("Vẽ"), icon: "draw" },
        { label: I18n.tr("Mã QR / mã vạch"), icon: "qr_code_2" }
    ]

    function close(): void { ShellState.close(); }
    Connections {
        target: ShellState
        function onQuickTabChanged() { if (ShellState.quickTab >= 0) { win.tab = ShellState.quickTab; ShellState.quickTab = -1; } }
        function onQuickPowerChanged() { if (ShellState.quickPower) { win.tab = 2; win.power = true; ShellState.quickPower = false; } }
    }
    onOpenChanged: if (open) {
        Sounds.play("swoosh");
        if (tab === 0) Qt.callLater(calc.focusInput);
        else if (tab === 5) Qt.callLater(code.focusInput);
    }

    visible: open || card.shown
    screen: Quickshell.screens.find(s => s.name === (pinnedOutput || focusedOutput)) ?? Quickshell.screens[0]
    color: "transparent"
    WlrLayershell.namespace: "sell-quickactions"
    WlrLayershell.layer: Niri.fullscreen ? WlrLayer.Overlay : WlrLayer.Top  // below the bar (bar floats over drawers)
    WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    // Frosted drawer when the theme is translucent (niri blurs behind the panel).
    BackgroundEffect.blurRegion: card.shown && Theme.transparency.enabled ? cardBlur : null
    Region {
        id: cardBlur
        // the panel plus the bar strips merged into it, blurred as one surface
        Region { regions: [card.blurShape] }   // the panel as drawn (ears, square attached corners)
        Region { x: card.stripX0; y: 0; width: Math.max(0, card.stripX1 - card.stripX0); height: card.merging ? card.clearTop : 0 }
    }
    anchors { top: true; bottom: true; left: true; right: true }

    MouseArea { anchors.fill: parent; onClicked: win.close() }
    Shortcut { sequence: "Escape"; onActivated: win.close() }

    EdgePanel {
        id: card
        edges: win.place.edges
        from: win.place.from
        open: win.open
        padding: 0
        panelWidth: 460
        panelHeight: Math.min(height, 620)


        RowLayout {
            anchors.fill: parent
            anchors.margins: Theme.padding.large
            spacing: Theme.spacing.large

            // Vertical tab rail
            ColumnLayout {
                Layout.alignment: Qt.AlignTop
                spacing: Theme.spacing.small
                Repeater {
                    model: win.tabs
                    IconButton {
                        required property var modelData
                        required property int index
                        icon: modelData.icon
                        tooltip: modelData.label
                        toggled: win.tab === index
                        padding: 10
                        onClicked: win.tab = index
                    }
                }
            }

            ColumnLayout {
                Layout.fillWidth: true
                Layout.fillHeight: true
                spacing: Theme.spacing.normal
                StyledText { text: win.tabs[win.tab].label; size: "large"; font.weight: Font.DemiBold }
                CalcAction { id: calc; visible: win.tab === 0; Layout.fillWidth: true }
                NotesAction { visible: win.tab === 1; Layout.fillWidth: true; Layout.fillHeight: true }
                RowLayout {
                    visible: win.tab === 2
                    Layout.alignment: Qt.AlignHCenter
                    spacing: Theme.spacing.small
                    Chip { icon: "timer"; text: I18n.tr("Đếm ngược"); selected: !win.power; onClicked: win.power = false }
                    Chip { icon: "power_settings_new"; text: I18n.tr("Hẹn giờ nguồn"); selected: win.power; badge: PowerTimer.active ? 1 : 0; onClicked: win.power = true }
                }
                TimerAction { visible: win.tab === 2 && !win.power; Layout.fillWidth: true }
                PowerTimerAction { visible: win.tab === 2 && win.power; Layout.fillWidth: true }
                PerfView { visible: win.tab === 3; active: win.open; Layout.fillWidth: true; compact: true }
                DrawAction { visible: win.tab === 4; Layout.fillWidth: true; Layout.fillHeight: true }
                CodeAction { id: code; visible: win.tab === 5; Layout.fillWidth: true }
                Item { visible: win.tab === 0 || win.tab === 2 || win.tab === 3 || win.tab === 5; Layout.fillHeight: true }
            }
        }
    }
}
