pragma Singleton
import QtQuick
import Quickshell
import qs.config
import "../lib/gameprofiles.js" as P

Singleton {
    id: root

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

    property bool ownsGameMode: false
    readonly property bool wantGameMode: profile.gameMode === true
    function syncGameMode(): void {
        if (wantGameMode) { if (!GameMode.active) GameMode.start(); ownsGameMode = true; }
        else if (ownsGameMode) { if (GameMode.active) GameMode.stop(); ownsGameMode = false; }
    }
    onWantGameModeChanged: syncGameMode()
    Component.onCompleted: Qt.callLater(syncGameMode)
}
