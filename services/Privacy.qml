pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Services.Pipewire
import "../lib/privacy.js" as P
import "../lib/audiostreams.js" as AS

// Who is using the microphone, the camera, the screen or the location (6.112.1) right now (bar chip: modules/bar/PrivacyIndicator).
// Mic / camera: PipeWire links that are Active from a source device into an app's input stream.
// Screen: niri's screencasts (portal / PipeWire casts; screencopy recorders like wf-recorder are not
// casts — the shell's own recording has its REC chip). Event-driven: no polling.
Singleton {
    id: root

    // a link group's state and its nodes' properties are only live while tracked — here, by this service
    // (the list from PwLists: no binding re-runs while the shell stops — 4.17)
    readonly property var groups: PwLists.linkGroups
    PwObjectTracker { objects: root.groups }
    PwObjectTracker { objects: root.groups.reduce((a, g) => a.concat([g.source, g.target].filter(n => !!n)), []) }

    readonly property var links: groups.map(g => ({
        active: g.state === PwLinkState.Active,
        source: { cls: String(g.source?.properties?.["media.class"] ?? "") },
        target: { cls: String(g.target?.properties?.["media.class"] ?? ""), props: g.target?.properties ?? {} }
    }))
    // (6.112.1: + the apps using the location — services/Location.qml, GeoClue; a DesktopId as its app's name)
    readonly property var usage: Object.assign(P.usage(links, Niri.state.casts ?? [], AS.streamInfo),
        { location: Location.users.map(id => id === "?" ? id : (Apps.lookup(id)?.name ?? id)) })
    // { kind: screen | camera | mic | location, icon, apps } or null
    readonly property var summary: P.summary(usage)
}
