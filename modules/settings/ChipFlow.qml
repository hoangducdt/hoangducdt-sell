import QtQuick
import QtQuick.Layouts
import qs.theme

Flow {
    id: root

    property alias model: chips.model
    property alias delegate: chips.delegate

    readonly property real naturalWidth: {
        let w = 0, n = 0;
        for (const c of root.children) if (c.implicitWidth > 0) { w += c.implicitWidth; n++; }
        return w + Math.max(0, n - 1) * root.spacing;
    }

    Layout.fillWidth: true
    Layout.preferredWidth: naturalWidth
    spacing: Theme.spacing.small

    Repeater { id: chips }
}
