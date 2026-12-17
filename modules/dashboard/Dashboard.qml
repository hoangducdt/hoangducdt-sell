import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import Quickshell
import qs.config
import qs.theme
import qs.services
import qs.components

// Drops down from the top centre (bar clock). Tabs: overview, media (+ lyrics, equaliser),
// performance, weather, disks, journal.
DrawerWindow {
    id: win
    // on this screen's bar edge (a vertical bar: out of its side)
    readonly property var place: Theme.panelPlaceFor(screen.name, "center", true)

    open: ShellState.openPanel === "dashboard"
    // ShellState.dashboardTab: the bar's clock / media / sysmon / weather open their own tab
    readonly property int tab: ShellState.dashboardTab
    readonly property var tabs: [
        { label: I18n.tr("Tổng quan"), icon: "dashboard" }, { label: "Media", icon: "music_note" },
        { label: I18n.tr("Hiệu năng"), icon: "speed" }, { label: I18n.tr("Thời tiết"), icon: "partly_cloudy_day" },
        { label: I18n.tr("Ổ đĩa"), icon: "hard_drive" }, { label: I18n.tr("Nhật ký"), icon: "receipt_long" }
    ].concat(Docker.installed ? [{ label: "Docker", icon: "deployed_code" }] : [])   // 6.153: only with Docker installed

    function close(): void { ShellState.close(); }
    onOpenChanged: if (open) Sounds.play("swoosh")

    layerNamespace: "sell-dashboard"
    panelCard: card

    MouseArea { anchors.fill: parent; onClicked: win.close() }
    Shortcut { sequence: "Escape"; onActivated: win.close() }
    Shortcut { sequence: "Space"; enabled: win.open && win.tab === 1; onActivated: Media.playPause() }
    Shortcut { sequence: "Tab"; onActivated: ShellState.dashboardTab = (win.tab + 1) % win.tabs.length }
    Shortcut { sequence: "Backtab"; onActivated: ShellState.dashboardTab = (win.tab + win.tabs.length - 1) % win.tabs.length }

    EdgePanel {
        id: card
        edges: win.place.edges
        from: win.place.from
        open: win.open
        padding: 0
        panelWidth: Math.min(width - 80, 1240)
        panelHeight: Math.min(height, col.implicitHeight + Theme.padding.extraLarge * 2)

        // Scrolls when the screen is shorter than the content.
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

                // Overview
                Overview { visible: win.tab === 0; Layout.fillWidth: true; active: win.open && win.tab === 0 }
                // 6.74: pinned folders / files and command shortcuts
                PinStrip { visible: win.tab === 0; Layout.fillWidth: true }

                MediaTab { visible: win.tab === 1; Layout.fillWidth: true; active: win.open && win.tab === 1 }
                PerfView { visible: win.tab === 2; Layout.fillWidth: true; active: win.open && win.tab === 2 }
                WeatherView { visible: win.tab === 3; Layout.fillWidth: true; active: win.open && win.tab === 3 }
                // 6.82: disk use, the home's biggest folders / files, cleanups
                StorageView { visible: win.tab === 4; Layout.fillWidth: true; active: win.open && win.tab === 4 }
                // 6.98: the systemd journal, by level / service
                JournalView { visible: win.tab === 5; Layout.fillWidth: true; active: win.open && win.tab === 5 }
                // 6.153: containers, images (only with Docker installed)
                Loader { active: Docker.installed; visible: win.tab === 6; Layout.fillWidth: true; sourceComponent: DockerView { active: win.open && win.tab === 6 } }
            }
        }
    }
}
