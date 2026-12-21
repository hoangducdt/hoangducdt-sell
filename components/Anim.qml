import QtQuick
import qs.theme

NumberAnimation {
    property string kind: "spatial"

    readonly property var _map: ({
        spatial: ["expressiveDefaultSpatial", "expressiveDefaultSpatial"],
        fastSpatial: ["expressiveFastSpatial", "expressiveFastSpatial"],
        slowSpatial: ["expressiveSlowSpatial", "expressiveSlowSpatial"],
        effects: ["expressiveDefaultEffects", "expressiveDefaultEffects"],
        fastEffects: ["expressiveFastEffects", "expressiveFastEffects"],
        slowEffects: ["expressiveSlowEffects", "expressiveSlowEffects"],
        standard: ["standard", "normal"],
        emphasized: ["emphasized", "large"]
    })
    readonly property var _entry: _map[kind] ?? _map.spatial

    duration: Theme.duration(_entry[1])
    easing.type: Easing.BezierSpline
    easing.bezierCurve: Theme.curves[_entry[0]]
}
