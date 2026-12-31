pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Services.Pipewire
import "../lib/privacy.js" as P
import "../lib/audiostreams.js" as AS

Singleton {
    id: root

    readonly property var groups: PwLists.linkGroups
    PwObjectTracker { objects: root.groups }
    PwObjectTracker { objects: root.groups.reduce((a, g) => a.concat([g.source, g.target].filter(n => !!n)), []) }

    readonly property var links: groups.map(g => ({
        active: g.state === PwLinkState.Active,
        source: { cls: String(g.source?.properties?.["media.class"] ?? ""), name: String(g.source?.name ?? ""), muted: g.source?.audio?.muted ?? false },
        target: { cls: String(g.target?.properties?.["media.class"] ?? ""), props: g.target?.properties ?? {} }
    }))
    readonly property var usage: Object.assign(P.usage(links, Niri.state.casts ?? [], AS.streamInfo),
        { location: Location.users.map(id => id === "?" ? id : (Apps.lookup(id)?.name ?? id)) })
    readonly property var summary: P.summary(usage)
}
