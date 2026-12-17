pragma Singleton
import QtQuick
import Quickshell
import qs.config
import "../lib/gameprofiles.js" as P

// 6.147: per-game profiles (docs/6.147-game-profiles.md). While a window of a game that has a profile
// is open (the focused one first), its parts are laid over the settings at run time — GameHud.cfg,
// Crosshair.cfg, Rgb's settings — and game mode is turned on when the profile asks; nothing is
// written to the config, so the game's window closing is the way back. (Do not disturb, the power
// profile and the screen staying on come with game mode; the keyboard layout per app: kbLayout.appRules.)
Singleton {
    id: root

    // (by its text: every Config.set hands back a new object — audit 10 R5)
    readonly property string profilesKey: JSON.stringify(Config.get("gameProfiles", ({})))
    readonly property var profiles: JSON.parse(profilesKey)
    readonly property var current: P.pick(Niri.windows ?? [], profiles)
    readonly property string key: current ? current.key : ""
    readonly property string appId: current ? current.appId : ""
    readonly property var profile: key ? P.clean(profiles[key]) : ({})
    readonly property var gameHud: profile.gameHud
    readonly property var crosshair: profile.crosshair
    readonly property var rgb: profile.rgb ?? null

    function set(k: string, p: var): void {
        const next = Object.assign({}, profiles);
        if (p) next[k] = P.clean(p); else delete next[k];
        Config.set("gameProfiles", next);
    }

    // game mode: on while a profile that asks for it is in force, off again when it ends. It takes game
    // mode over even when it was on already (turned on by hand, or kept from before a shell restart):
    // closing the game ends it.
    property bool ownsGameMode: false
    readonly property bool wantGameMode: profile.gameMode === true
    function syncGameMode(): void {
        if (wantGameMode) { if (!GameMode.active) GameMode.start(); ownsGameMode = true; }
        else if (ownsGameMode) { if (GameMode.active) GameMode.stop(); ownsGameMode = false; }
    }
    onWantGameModeChanged: syncGameMode()
    Component.onCompleted: Qt.callLater(syncGameMode)
}
