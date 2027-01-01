import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import Quickshell
import qs.config
import qs.theme
import qs.services
import qs.components

DrawerWindow {
    id: win
    readonly property var place: Theme.panelPlaceFor(screen ? screen.name : "", "center", true)

    open: ShellState.openPanel === "dashboard"
    readonly property int tab: ShellState.dashboardTab
    readonly property var tabs: [
        { label: I18n.tr("Tổng quan"), icon: "dashboard" }, { label: I18n.tr("Media"), icon: "music_note" },
        { label: I18n.tr("Hiệu năng"), icon: "speed" }, { label: I18n.tr("Thời tiết"), icon: "partly_cloudy_day" },
        { label: I18n.tr("Ổ đĩa"), icon: "hard_drive" }, { label: I18n.tr("Nhật ký"), icon: "receipt_long" }
    ].concat(Docker.installed ? [{ label: "Docker", icon: "deployed_code" }] : [])

    function close(): void { ShellState.close(); }
    onOpenChanged: {
        if (!open) return;
        Sounds.play("swoosh");
        if (!Docker.installed) Docker.refresh();
    }

    layerNamespace: "sell-dashboard"
    panelCard: card

    MouseArea { anchors.fill: parent; onClicked: win.close() }
    Shortcut { sequence: "Escape"; onActivated: win.close() }
    Shortcut { sequence: "Space"; enabled: win.open && win.tab === 1; onActivated: Media.playPause() }
    Shortcut { sequence: "Ctrl+Tab"; onActivated: ShellState.dashboardTab = (win.tab + 1) % win.tabs.length }
    Shortcut { sequence: "Ctrl+Shift+Tab"; onActivated: ShellState.dashboardTab = (win.tab + win.tabs.length - 1) % win.tabs.length }

    EdgePanel {
        id: card
        edges: win.place.edges
        from: win.place.from
        open: win.open
        padding: 0
        panelWidth: Math.min(width - 80, 1240)
        panelHeight: Math.min(height, col.implicitHeight + Theme.padding.extraLarge * 2)

        Flickable {
            id: scroller
            anchors.fill: parent
            contentWidth: width
            contentHeight: col.implicitHeight + Theme.padding.extraLarge * 2
            interactive: contentHeight > height + 1
            boundsBehavior: Flickable.StopAtBounds
            clip: interactive
            ScrollBar.vertical: ScrollBar { policy: scroller.interactive ? ScrollBar.AsNeeded : ScrollBar.AlwaysOff }

            ColumnLayout {
                id: col
                x: Theme.padding.extraLarge
                y: Theme.padding.extraLarge
                width: scroller.width - Theme.padding.extraLarge * 2
                spacing: Theme.spacing.large

                RowLayout {
                    Layout.alignment: Qt.AlignHCenter
                    spacing: Theme.spacing.small
                    Repeater {
                        model: win.tabs
                        Chip {
                            required property var modelData
                            required property int index
                            text: modelData.label
                            icon: modelData.icon
                            selected: win.tab === index
                            onClicked: ShellState.dashboardTab = index
                        }
                    }
                }

                TabLoader { shown: win.open && win.tab === 0; current: win.tab === 0; seen: true; sourceComponent: Component { Overview { active: win.open && win.tab === 0 } } }
                TabLoader { shown: win.open && win.tab === 0; current: win.tab === 0; seen: true; sourceComponent: Component { PinStrip {} } }
                TabLoader { shown: win.open && win.tab === 1; current: win.tab === 1; sourceComponent: Component { MediaTab { active: win.open && win.tab === 1 } } }
                TabLoader { shown: win.open && win.tab === 2; current: win.tab === 2; sourceComponent: Component { PerfView { active: win.open && win.tab === 2 } } }
                TabLoader { shown: win.open && win.tab === 3; current: win.tab === 3; sourceComponent: Component { WeatherView { active: win.open && win.tab === 3 } } }
                TabLoader { shown: win.open && win.tab === 4; current: win.tab === 4; sourceComponent: Component { StorageView { active: win.open && win.tab === 4 } } }
                TabLoader { shown: win.open && win.tab === 5; current: win.tab === 5; sourceComponent: Component { JournalView { active: win.open && win.tab === 5 } } }
                TabLoader { shown: win.open && win.tab === 6; current: win.tab === 6; visible: current && Docker.installed; active: seen && Docker.installed; sourceComponent: Component { DockerView { active: win.open && win.tab === 6 } } }
            }
        }
    }
}
