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
    property string chosen: ""
    readonly property string pinned: Config.get("media.pinnedPlayer", "")
    readonly property var playerInfo: players.map(p => ({ key: p.dbusName, identity: p.identity, playing: p.isPlaying }))
    readonly property int activeIndex: MP.pick(playerInfo, chosen, pinned)
    readonly property MprisPlayer active: activeIndex >= 0 ? players[activeIndex] : null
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
    readonly property real liveLength: active && active.lengthSupported ? active.length : 0
    readonly property string trackKey: (active?.identity ?? "") + "|" + (active?.trackTitle ?? "")
    property real lastLength: 0
    onLiveLengthChanged: if (liveLength > 0) lastLength = liveLength
    onTrackKeyChanged: lastLength = 0
    readonly property real length: liveLength > 0 ? liveLength : lastLength

    function fmt(s: real): string { return Df.duration(s); }
    function playPause(): void {
        if (active?.canTogglePlaying)
            active.togglePlaying();
    }
    function halt(p: var): void {
        if (!p) return;
        if (p.canPause) p.pause();
        else if (p.canControl) p.stop();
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
