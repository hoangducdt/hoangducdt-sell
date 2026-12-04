import QtQuick
import qs.theme
import qs.services
import "../lib/tooltips.js" as Tips

// Round icon button. type: "text" (transparent) | "tonal" | "filled"
StyledRect {
    id: root

    property alias icon: label.icon
    property alias fallback: label.fallback
    property string type: "text"
    property bool toggled: false
    property bool disabled: false
    property int padding: Theme.padding.small
    property alias iconSize: label.font.pixelSize
    // shown after a short hover (components/Tooltip.qml); default: what this icon usually means (lib/tooltips.js)
    property string tooltip: Tips.forIcon(label.icon)
    signal clicked(var mouse)

    implicitWidth: label.implicitHeight + padding * 2
    implicitHeight: implicitWidth
    radius: Theme.rounding.full
    color: {
        if (type === "filled" || toggled) return Theme.colors.m3primary;
        if (type === "tonal") return Theme.colors.m3secondaryContainer;
        return "transparent";
    }
    opacity: disabled ? 0.4 : 1

    StateLayer {
        id: hover
        disabled: root.disabled
        color: label.color
        onActivated: m => {
            Sounds.play("click");
            root.clicked(m);
        }
    }

    MaterialIcon {
        id: label

        anchors.centerIn: parent
        fill: root.toggled ? 1 : 0
        color: {
            if (root.type === "filled" || root.toggled) return Theme.colors.m3onPrimary;
            if (root.type === "tonal") return Theme.colors.m3onSecondaryContainer;
            return Theme.colors.m3onSurface;
        }
    }

    Tooltip { target: root; text: I18n.tr(root.tooltip); hovered: hover.containsMouse }
}
