import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import Quickshell.Wayland._BackgroundEffect
import qs.config
import qs.theme
import qs.services
import qs.components

// Drops down from the top centre (bar clock). Tabs: overview, media (+ lyrics, equaliser),
// performance, weather.
PanelWindow {
    id: win
    // on this screen's bar edge (a vertical bar: out of its side)
    readonly property var place: Theme.panelPlaceFor(screen.name, "center", true)

    readonly property bool open: ShellState.openPanel === "dashboard"
    readonly property string focusedOutput: Niri.focusedOutput ?? ""
    // The screen is chosen when the window opens and kept while it is visible: with
    // focus-follows-mouse, moving to another monitor must not drag an open panel along.
    property string pinnedOutput: ""
    onFocusedOutputChanged: if (!visible) pinnedOutput = focusedOutput
    onVisibleChanged: if (!visible) pinnedOutput = focusedOutput   // refresh on hide (a latch on show moved a shown surface: a binding loop)
    // ShellState.dashboardTab: the bar's clock / media / sysmon / weather open their own tab
    readonly property int tab: ShellState.dashboardTab
    readonly property var tabs: [
        { label: I18n.tr("Tổng quan"), icon: "dashboard" }, { label: "Media", icon: "music_note" },
        { label: I18n.tr("Hiệu năng"), icon: "speed" }, { label: I18n.tr("Thời tiết"), icon: "partly_cloudy_day" }
    ]

    function close(): void { ShellState.close(); }
    onOpenChanged: if (open) Sounds.play("swoosh")

    visible: open || card.shown
    screen: Quickshell.screens.find(s => s.name === (pinnedOutput || focusedOutput)) ?? Quickshell.screens[0]
    color: "transparent"
    WlrLayershell.namespace: "sell-dashboard"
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

                MediaTab { visible: win.tab === 1; Layout.fillWidth: true; active: win.open && win.tab === 1 }
                PerfView { visible: win.tab === 2; Layout.fillWidth: true; active: win.open && win.tab === 2 }
                WeatherView { visible: win.tab === 3; Layout.fillWidth: true; active: win.open && win.tab === 3 }
            }
        }
    }
}
