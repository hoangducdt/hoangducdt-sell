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

PanelWindow {
    ScaleRepaint {}
    id: win

    readonly property bool open: GameHud.deskOpen
    visible: open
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
        MouseArea { anchors.fill: parent }

        RowLayout {
            anchors.fill: parent
            anchors.margins: Theme.padding.large
            spacing: Theme.spacing.large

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
                    IconButton { icon: "flag"; tooltip: I18n.tr("Ghi vòng"); disabled: !Stopwatch.state.running; onClicked: Stopwatch.lap() }
                    IconButton { icon: "restart_alt"; onClicked: Stopwatch.reset() }
                }
                RowLayout {
                    Layout.fillWidth: true
                    IconButton { icon: Audio.icon(); tooltip: Audio.muted ? I18n.tr("Bật tiếng") : I18n.tr("Tắt tiếng"); onClicked: Audio.toggleMute() }
                    ValueSlider { Layout.fillWidth: true; from: 0; to: Audio.maxVolume * 100; suffix: "%"; value: Audio.volume * 100; onMoved: v => Audio.setVolume(v / 100) }
                }
                RowLayout {
                    Layout.fillWidth: true
                    IconButton { icon: Audio.micMuted ? "mic_off" : "mic"; onClicked: Audio.toggleMicMute() }
                    ValueSlider { Layout.fillWidth: true; from: 0; to: 100; suffix: "%"; value: Audio.micVolume * 100; onMoved: v => Audio.setMicVolume(v / 100) }
                }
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
                        ValueSlider { Layout.fillWidth: true; from: 0; to: 100; suffix: "%"; value: Audio.level(app.modelData.node) * 100; onMoved: v => Audio.put(app.modelData.node, v / 100) }
                    }
                }
                Item { Layout.fillHeight: true }
            }
            NotesAction {
                Layout.fillWidth: true
                Layout.fillHeight: true
            }
        }
    }
}
