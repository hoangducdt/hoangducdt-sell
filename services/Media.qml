pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Services.Mpris
import qs.config
import "../lib/datefmt.js" as Df
import "../lib/mediaplayers.js" as MP

Singleton {
    id: root

    readonly property var players: Mpris.players.values
    // Which player the controls drive (5.78, lib/mediaplayers.js): the pinned app (media.pinnedPlayer)
    // while it runs, else the one picked in the UI this session, else a playing one, else the first.
    property string chosen: ""
    readonly property string pinned: Config.get("media.pinnedPlayer", "")
    readonly property var playerInfo: players.map(p => ({ key: p.dbusName, identity: p.identity, playing: p.isPlaying }))
    readonly property int activeIndex: MP.pick(playerInfo, chosen, pinned)
    readonly property MprisPlayer active: activeIndex >= 0 ? players[activeIndex] : null
    // switch to the next / previous player (dir 1 / -1); a pin that holds another app is dropped
    function cyclePlayer(dir: int): void {
        const key = MP.cycle(playerInfo, activeIndex, dir);
        if (!key) return;
        chosen = key;
        const next = players.find(p => p.dbusName === key);
        if (pinned && next && next.identity.toLowerCase() !== pinned.toLowerCase()) Config.set("media.pinnedPlayer", "");
    }
    readonly property bool activePinned: !!active && pinned !== "" && active.identity.toLowerCase() === pinned.toLowerCase()
    function togglePin(): void {
        if (!active) return;
        Config.set("media.pinnedPlayer", activePinned ? "" : active.identity);
    }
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
