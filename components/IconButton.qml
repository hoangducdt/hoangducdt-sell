import QtQuick
import qs.theme
import qs.services
import "../lib/tooltips.js" as Tips

StyledRect {
    id: root

    property alias icon: label.icon
    property alias fallback: label.fallback
    property string type: "text"
    property bool toggled: false
    property bool disabled: false
    property int padding: Theme.padding.small
    property alias iconSize: label.font.pixelSize
    property string tooltip: Tips.forIcon(label.icon)
    property string confirm: ""
    property var subject
    readonly property bool armed: ask.on
    signal clicked(var mouse)

    implicitWidth: label.implicitHeight + padding * 2
    implicitHeight: implicitWidth
    radius: Theme.rounding.full
    color: {
        if (armed) return Theme.colors.m3error;
        if (type === "filled" || toggled) return Theme.colors.m3primary;
        if (type === "tonal") return Theme.colors.m3secondaryContainer;
        return "transparent";
    }
    opacity: disabled ? 0.4 : 1

    StateLayer {
        id: hover
        disabled: root.disabled
        color: label.color
        says: I18n.tr(root.armed ? root.confirm : root.tooltip)
        onActivated: m => {
            Sounds.play("click");
            if (root.confirm === "" || ask.press()) root.clicked(m);
        }
    }

    MaterialIcon {
        id: label

        anchors.centerIn: parent
        fill: root.toggled ? 1 : 0
        color: {
            if (root.armed) return Theme.colors.m3onError;
            if (root.type === "filled" || root.toggled) return Theme.colors.m3onPrimary;
            if (root.type === "tonal") return Theme.colors.m3onSecondaryContainer;
            return Theme.colors.m3onSurface;
        }
    }

    AskTwice { id: ask; shown: root.visible; subject: root.subject }
    Tooltip { target: root; text: I18n.tr(root.armed ? root.confirm : root.tooltip); hovered: hover.hovered }
}
