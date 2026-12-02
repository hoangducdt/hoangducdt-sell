pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Services.Pipewire
import "../lib/audiostreams.js" as AS

Singleton {
    id: root

    // Every app output stream (track them all so their properties load; hidden ones — the
    // shell's own UI sounds, the equalizer's output — are left out where apps are listed).
    readonly property var streams: Pipewire.nodes.values.filter(n => n.audio && n.isStream && n.isSink)
    readonly property var appStreams: streams.filter(n => !AS.streamInfo(n.properties, n.name).hidden)
    PwObjectTracker { objects: root.streams }
    // the app streams playing now (a link Active; paused / corked / idle ones are left out)
    Instantiator {
        id: linkTrackers
        model: root.appStreams
        delegate: PwNodeLinkTracker {
            required property var modelData
            node: modelData
            readonly property bool active: {
                const g = linkGroups ?? [], s = [];
                for (let i = 0; i < g.length; i++) s.push(g[i]?.state);
                return AS.playing(s, PwLinkState.Active);
            }
        }
    }
    readonly property var playingStreams: {
        const out = [];
        for (let i = 0; i < linkTrackers.count; i++) {
            const t = linkTrackers.objectAt(i);
            if (t?.active) out.push(t.node);
        }
        return out;
    }
    function isPlaying(n: var): bool { return playingStreams.indexOf(n) >= 0; }
    // { name, media, image } of a stream: the real app (Chromium/Electron report generic names),
    // its icon from the desktop entry / icon theme ("" = none found)
    function streamApp(n: var): var {
        const i = AS.streamInfo(n?.properties, n?.name);
        const e = i.icon ? DesktopEntries.heuristicLookup(i.icon) : null;
        return { name: e?.name && i.name.toLowerCase() === i.icon.toLowerCase() ? e.name : i.name, media: i.media,
                 image: i.icon ? Quickshell.iconPath(e?.icon ?? i.icon, true) : "" };
    }

    readonly property PwNode sink: Pipewire.defaultAudioSink
    readonly property PwNode source: Pipewire.defaultAudioSource
    readonly property bool ready: !!sink?.audio
    readonly property real volume: sink?.audio?.volume ?? 0
    readonly property bool muted: sink?.audio?.muted ?? false
    readonly property real micVolume: source?.audio?.volume ?? 0
    readonly property bool micMuted: source?.audio?.muted ?? false
    readonly property real step: 0.05
    readonly property real maxVolume: 1.0

    function setVolume(v: real): void {
        if (sink?.audio) {
            sink.audio.muted = false;
            sink.audio.volume = Math.max(0, Math.min(maxVolume, v));
        }
    }
    function up(): void {
        if (sink?.audio) {
            sink.audio.muted = false;
            sink.audio.volume = Math.min(Math.max(maxVolume, volume), volume + step);
        }
    }
    function down(): void {
        setVolume(volume - step);
    }
    function toggleMute(): void {
        if (sink?.audio)
            sink.audio.muted = !sink.audio.muted;
    }
    function toggleMicMute(): void {
        if (source?.audio)
            source.audio.muted = !source.audio.muted;
    }
    function setMicVolume(v: real): void {
        if (source?.audio)
            source.audio.volume = Math.max(0, Math.min(1, v));
    }

    function icon(): string {
        if (muted || volume <= 0) return "volume_off";
        if (volume < 0.34) return "volume_mute";
        if (volume < 0.67) return "volume_down";
        return "volume_up";
    }

    PwObjectTracker {
        objects: [root.sink, root.source]
    }
}
