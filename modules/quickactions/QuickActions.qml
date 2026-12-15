import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.config
import qs.theme
import qs.services
import qs.components
import "../dashboard"

// Left drawer with small tools: calculator, notes, timer, system usage, sketch pad.
DrawerWindow {
    id: win
    // on this screen's bar edge (a vertical bar: out of its side)
    readonly property var place: Theme.panelPlaceFor(screen.name, "start", false)

    open: ShellState.openPanel === "quickactions"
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
        function onQuickCodeChanged() { if (ShellState.quickCode) { code.show(ShellState.quickCode); ShellState.quickCode = ""; } }
        function onQuickPowerChanged() { if (ShellState.quickPower) { win.tab = 2; win.power = true; ShellState.quickPower = false; } }
    }
    onOpenChanged: if (open) {
        Sounds.play("swoosh");
        if (tab === 0) Qt.callLater(calc.focusInput);
        else if (tab === 5) Qt.callLater(code.focusInput);
    }

    layerNamespace: "sell-quickactions"
    panelCard: card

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
