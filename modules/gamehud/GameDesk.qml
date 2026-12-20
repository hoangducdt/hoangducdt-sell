import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Wayland
import Quickshell.Services.Pipewire
import qs.theme
import qs.services
import qs.components
import "../settings"
import "../quickactions"
import "../../lib/gamedesk.js" as G
import "../../lib/audiostreams.js" as AS

// 6.115: the game desk — a card on the Overlay layer (above fullscreen games), in the middle of the
// focused screen, while GameHud.deskOpen (qs ipc call gamehud desk, the launcher): clock + stopwatch,
// output / mic volume, Discord's mic and sound muted in one click, volume per app, the notes.
// Esc / a click outside the card closes it; the game keeps running under it.
PanelWindow {
    id: win

    readonly property bool open: GameHud.deskOpen
    visible: open
    // (the screen latched while shown, taken again once hidden: a PanelWindow whose screen changes while
    // shown breaks Qt 6.12's rule — a segfault, audit 11 R3#6; as modules/osd/Osd.qml)
    readonly property string followOutput: Niri.focusedOutput ?? ""
    property string pinnedOutput: followOutput
    onFollowOutputChanged: if (!visible) pinnedOutput = followOutput
    onVisibleChanged: if (!visible) pinnedOutput = followOutput
    screen: Quickshell.screens.find(s => s.name === (pinnedOutput || followOutput)) ?? Quickshell.screens[0]
    color: Qt.alpha("#000000", 0.35)
    WlrLayershell.namespace: "sell-gamedesk"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    anchors { top: true; bottom: true; left: true; right: true }

    // every audio stream, capture ones too (Discord's mic): tracked only while the desk is open
    readonly property var nodes: open ? PwLists.nodes.filter(n => n.audio && n.isStream) : []
    PwObjectTracker { objects: win.nodes }
    readonly property var rows: nodes.map(n => ({ id: n.id, node: n, sink: n.isSink, muted: n.audio?.muted ?? false,
                                                 info: AS.streamInfo(n.properties, n.name) })).filter(r => !r.info.hidden)
    readonly property var dc: G.discord(rows)
    function muteIds(ids: var, on: bool): void {
        for (const r of rows) if (ids.indexOf(r.id) >= 0 && r.node.audio) r.node.audio.muted = on;
    }

    MouseArea { anchors.fill: parent; onClicked: GameHud.deskOpen = false }
    Item {
        anchors.fill: parent
        focus: win.open
        Keys.onPressed: e => { if (e.key === Qt.Key_Escape) { GameHud.deskOpen = false; e.accepted = true; } }
    }

    StyledRect {
        id: card
        anchors.centerIn: parent
        width: Math.min(760, parent.width - 48)
        height: Math.min(560, parent.height - 48)
        radius: Theme.rounding.large
        color: Theme.colors.m3surfaceContainer
        MouseArea { anchors.fill: parent }   // (a click on the card does not close it)

        RowLayout {
            anchors.fill: parent
            anchors.margins: Theme.padding.large
            spacing: Theme.spacing.large

            // left: time, stopwatch, sound
            ColumnLayout {
                Layout.preferredWidth: 380
                Layout.fillHeight: true
                spacing: Theme.spacing.small
                StyledText {
                    id: clock
                    text: Qt.formatTime(now, "hh:mm:ss")
                    property date now: new Date()
                    Timer { interval: 1000; repeat: true; running: win.open; triggeredOnStart: true; onTriggered: clock.now = new Date() }
                    font.pixelSize: 40; font.weight: Font.Bold
                }
                RowLayout {
                    spacing: Theme.spacing.small
                    MaterialIcon { icon: "timer" }
                    StyledText { text: Stopwatch.fmt(Stopwatch.elapsed); font.family: Theme.monoFamily ?? Theme.fontFamily }
                    IconButton { icon: Stopwatch.state.running ? "pause" : "play_arrow"; onClicked: Stopwatch.toggle() }
                    IconButton { icon: "flag"; disabled: !Stopwatch.state.running; onClicked: Stopwatch.lap() }
                    IconButton { icon: "restart_alt"; onClicked: Stopwatch.reset() }
                }
                RowLayout {
                    Layout.fillWidth: true
                    IconButton { icon: Audio.icon(); onClicked: Audio.toggleMute() }
                    ValueSlider { Layout.fillWidth: true; from: 0; to: Audio.maxVolume * 100; suffix: "%"; value: Audio.volume * 100; onMoved: v => Audio.setVolume(v / 100) }
                }
                RowLayout {
                    Layout.fillWidth: true
                    IconButton { icon: Audio.micMuted ? "mic_off" : "mic"; onClicked: Audio.toggleMicMute() }
                    ValueSlider { Layout.fillWidth: true; from: 0; to: 100; suffix: "%"; value: Audio.micVolume * 100; onMoved: v => Audio.setMicVolume(v / 100) }
                }
                // Discord: its mic / its sound (each stream it has, muted together)
                RowLayout {
                    spacing: Theme.spacing.small
                    Chip {
                        icon: win.dc.micMuted ? "mic_off" : "mic"
                        text: win.dc.mic.length ? (win.dc.micMuted ? I18n.tr("Bật mic Discord") : I18n.tr("Tắt mic Discord")) : I18n.tr("Discord chưa dùng mic")
                        enabled: win.dc.mic.length > 0
                        onClicked: win.muteIds(win.dc.mic, !win.dc.micMuted)
                    }
                    Chip {
                        icon: win.dc.outMuted ? "volume_off" : "headphones"
                        text: win.dc.outMuted ? I18n.tr("Nghe Discord") : I18n.tr("Tắt tiếng Discord")
                        visible: win.dc.out.length > 0
                        onClicked: win.muteIds(win.dc.out, !win.dc.outMuted)
                    }
                }
                StyledText { text: I18n.tr("Ứng dụng"); font.weight: Font.DemiBold; color: Theme.colors.m3onSurfaceVariant; visible: apps.count > 0 }
                Repeater {
                    id: apps
                    model: G.mixer(win.rows)
                    RowLayout {
                        id: app
                        required property var modelData
                        Layout.fillWidth: true
                        IconButton { icon: app.modelData.muted ? "volume_off" : "volume_up"; onClicked: { if (app.modelData.node.audio) app.modelData.node.audio.muted = !app.modelData.muted; } }
                        StyledText { text: app.modelData.info.name; Layout.preferredWidth: 110; elide: Text.ElideRight }
                        ValueSlider { Layout.fillWidth: true; from: 0; to: 100; suffix: "%"; value: (app.modelData.node.audio?.volume ?? 0) * 100; onMoved: v => { if (app.modelData.node.audio) app.modelData.node.audio.volume = v / 100; } }
                    }
                }
                Item { Layout.fillHeight: true }
            }
            // right: the notes (the same notes as Quick Actions)
            NotesAction {
                Layout.fillWidth: true
                Layout.fillHeight: true
            }
        }
    }
}
