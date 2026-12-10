import QtQuick
import qs.theme

ColorAnimation {
    duration: Theme.duration("expressiveDefaultEffects")
    easing.type: Easing.BezierSpline
    easing.bezierCurve: Theme.curves.expressiveDefaultEffects
}
