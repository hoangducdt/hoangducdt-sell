import QtQuick
import QtQuick.Layouts

Loader {
    property bool shown: false
    property bool current: false
    property bool seen: false
    onShownChanged: if (shown) seen = true
    Component.onCompleted: if (shown) seen = true
    active: seen
    visible: current
    Layout.fillWidth: true
}
