import QtQuick
import Quickshell

// The blur behind one bar group, the shape it is drawn with: its own corner radii (the "edge"
// style squares the corners on the screen edge) plus its concave fillets (each an r×r square minus
// the circle its arc is cut from). A rounded rect with one radius left the square corners and the
// fillets unblurred — the group showed as two parts.
Region {
    id: gb
    property Item group: null
    property bool attached: false
    readonly property bool on: !!group && group.visible && !group.merged
    readonly property real pill: group ? Math.min(group.width, group.height) / 2 : 0
    item: on ? group : null
    topLeftRadius: attached ? (group?.topLeftRadius ?? 0) : pill
    topRightRadius: attached ? (group?.topRightRadius ?? 0) : pill
    bottomLeftRadius: attached ? (group?.bottomLeftRadius ?? 0) : pill
    bottomRightRadius: attached ? (group?.bottomRightRadius ?? 0) : pill
    readonly property var fillets: on && attached ? (group.fillets ?? []) : []
    Region { item: gb.fillets[0] ?? null; Region { item: gb.fillets[0]?.circle ?? null; shape: RegionShape.Ellipse; intersection: Intersection.Subtract } }
    Region { item: gb.fillets[1] ?? null; Region { item: gb.fillets[1]?.circle ?? null; shape: RegionShape.Ellipse; intersection: Intersection.Subtract } }
    Region { item: gb.fillets[2] ?? null; Region { item: gb.fillets[2]?.circle ?? null; shape: RegionShape.Ellipse; intersection: Intersection.Subtract } }
    Region { item: gb.fillets[3] ?? null; Region { item: gb.fillets[3]?.circle ?? null; shape: RegionShape.Ellipse; intersection: Intersection.Subtract } }
}
