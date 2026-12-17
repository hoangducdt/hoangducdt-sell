pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Services.Pipewire
import qs.config
import "../lib/audiostreams.js" as AS
import "../lib/audiodev.js" as AD
import "../lib/volprefs.js" as VP

Singleton {
    id: root

    // Every app output stream (track them all so their properties load; hidden ones — the
    // shell's own UI sounds, the equalizer's output — are left out where apps are listed).
    // (lists from PwLists, objects read here tracked here: no binding re-runs while the shell stops — 4.17)
    readonly property var streams: PwLists.nodes.filter(n => n.audio && n.isStream && n.isSink)
    readonly property var appStreams: streams.filter(n => !AS.streamInfo(n.properties, n.name).hidden)
    PwObjectTracker { objects: root.streams }
    // every device node (outputs' names / descriptions are read below)
    readonly property var devices: PwLists.nodes.filter(n => n.audio && !n.isStream)
    PwObjectTracker { objects: root.devices }
    // the streams playing now: one of their link groups (stream → device) is Active; paused / corked /
    // idle ones are left out. (PwNodeLinkTracker on an output stream only sees links *into* it — none.)
    // The groups' state is only bound while tracked.
    PwObjectTracker { objects: PwLists.linkGroups }
    readonly property var playingIds: AS.playingIds(PwLists.linkGroups, PwLinkState.Active)
    function isPlaying(n: var): bool { return !!n && playingIds.indexOf(n.id) >= 0; }
    // { name, media, image } of a stream: the real app (Chromium/Electron report generic names),
    // its icon from the desktop entry / icon theme ("" = none found)
    function streamApp(n: var): var {
        const i = AS.streamInfo(n?.properties, n?.name);
        const e = i.icon ? DesktopEntries.heuristicLookup(i.icon) : null;
        return { name: e?.name && i.name.toLowerCase() === i.icon.toLowerCase() ? e.name : i.name, media: i.media,
                 image: i.icon ? Icons.path(e?.icon ?? i.icon, true) : "" };
    }

    readonly property PwNode sink: Pipewire.defaultAudioSink
    // The output in use: the device the equalizer / mono sink feeds when it is on, else the default sink.
    readonly property var outputs: VP.outputs(Equalizer.realSinks() ?? [], prefs.ignored)
    readonly property string outputName: Equalizer.active ? (Equalizer.activeTarget || Equalizer.target) : (sink?.name ?? "")
    readonly property string outputLabel: AD.label(outputs.find(n => n.name === outputName) ?? (Equalizer.active ? null : sink))
    function setOutput(n: var): void {
        if (!n) return;
        if (Equalizer.active) Equalizer.retarget(n.name);     // (moved live: playback goes on)
        else Pipewire.preferredDefaultAudioSink = n;
    }
    // to the next / previous output (key, IPC `audio nextOutput`); the OSD names it
    function cycleOutput(dir: int): void {
        const name = AD.nextOutput(outputs.map(n => n.name), outputName, dir);
        setOutput(outputs.find(n => n.name === name) ?? null);
    }
    readonly property PwNode source: Pipewire.defaultAudioSource
    readonly property bool ready: !!sink?.audio
    readonly property real volume: sink?.audio?.volume ?? 0
    readonly property bool muted: sink?.audio?.muted ?? false
    readonly property real micVolume: source?.audio?.volume ?? 0
    readonly property bool micMuted: source?.audio?.muted ?? false
    // 6.45: ceiling (up to 150 %), step, reversed wheel, dB, sinks left out (lib/volprefs.js)
    readonly property var prefs: VP.audio(Config.get("audio", ({})))
    readonly property real step: prefs.step
    readonly property real maxVolume: prefs.max
    readonly property string label: VP.label(volume, muted, prefs)

    function setVolume(v: real): void {
        if (sink?.audio) {
            sink.audio.muted = false;
            sink.audio.volume = Math.max(0, Math.min(maxVolume, v));
        }
    }
    function stepBy(dir: int, wheel: bool): void {
        if (!sink?.audio) return;
        const v = VP.stepTo(volume, dir, prefs, wheel);
        if (v > volume) sink.audio.muted = false;
        sink.audio.volume = v;
    }
    function up(): void { stepBy(1, false); }
    function down(): void { stepBy(-1, false); }
    function wheel(dir: int): void { stepBy(dir, true); }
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
