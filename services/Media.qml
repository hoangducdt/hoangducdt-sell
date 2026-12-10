pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Services.Mpris
import "../lib/datefmt.js" as Df

Singleton {
    id: root

    readonly property var players: Mpris.players.values
    // Prefer a playing player, else the first one.
    readonly property MprisPlayer active: players.find(p => p.isPlaying) ?? players[0] ?? null
    // Track length that survives a seek: some players (Firefox) drop the length from their
    // metadata for a moment after seeking, which hid the seek bar.
    readonly property real liveLength: active && active.lengthSupported ? active.length : 0
    readonly property string trackKey: (active?.identity ?? "") + "|" + (active?.trackTitle ?? "")
    property real lastLength: 0
    onLiveLengthChanged: if (liveLength > 0) lastLength = liveLength
    onTrackKeyChanged: lastLength = 0       // a new track: no length until it reports one
    readonly property real length: liveLength > 0 ? liveLength : lastLength

    function fmt(s: real): string { return Df.duration(s); }   // "m:ss" / "h:mm:ss"
    function playPause(): void {
        if (active?.canTogglePlaying)
            active.togglePlaying();
    }
    function next(): void {
        if (active?.canGoNext)
            active.next();
    }
    function prev(): void {
        if (active?.canGoPrevious)
            active.previous();
    }
}
