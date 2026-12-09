import QtQuick
import QtQuick.Layouts
import Quickshell.Widgets
import qs.theme
import qs.services

// One row of a small menu (dock app menu, desktop menu, tray menu, launcher app menu): icon + label,
// tinted on hover, a tick sound on click. danger: red; dim: disabled look (still emits — the caller
// decides); check ≥ 0 / radio: a check box / radio mark in place of the icon; iconSource: an image
// icon; more: a sub-menu arrow; caps: the tray's small uppercase label (mnemonics stripped).
StyledRect {
    id: mi
    property string icon: ""
    property string iconSource: ""
    property string label
    property bool danger: false
    property bool dim: false
    property int check: -1
    property bool radio: false
    property bool more: false
    property bool caps: false
    signal activated

    Layout.fillWidth: true
    implicitHeight: 34
    implicitWidth: rowL.implicitWidth + Theme.padding.normal * 2
    radius: Theme.rounding.normal
    color: hov.hovered && !dim ? Qt.alpha(danger ? Theme.colors.m3error : Theme.colors.m3primary, 0.14) : "transparent"
    RowLayout {
        id: rowL
        anchors.fill: parent
        anchors.leftMargin: Theme.padding.normal
        anchors.rightMargin: Theme.padding.normal
        spacing: Theme.spacing.normal
        MaterialIcon {
            visible: mi.check >= 0 || mi.icon !== ""
            icon: mi.check < 0 ? mi.icon : mi.radio ? (mi.check === 1 ? "radio_button_checked" : "radio_button_unchecked")
                : (mi.check === 1 ? "check_box" : "check_box_outline_blank")
            font.pixelSize: mi.caps ? 16 : 18
            color: mi.danger ? Theme.colors.m3error : Theme.colors.m3primary
        }
        IconImage {
            visible: mi.iconSource !== "" && mi.check < 0 && mi.icon === ""
            implicitSize: 16
            source: mi.iconSource
        }
        StyledText {
            Layout.fillWidth: true
            text: mi.caps ? mi.label.replace(/_(?=\S)/g, "").toUpperCase() : mi.label   // (tray: strip mnemonics)
            font.letterSpacing: mi.caps ? 1.2 : 0
            font.weight: mi.caps ? Font.DemiBold : Font.Normal
            size: mi.caps ? "small" : "normal"
            color: mi.dim ? Theme.colors.m3outline : mi.danger ? Theme.colors.m3error : Theme.colors.m3onSurface
            elide: Text.ElideRight
        }
        MaterialIcon { visible: mi.more; icon: "chevron_right"; font.pixelSize: 16; color: Theme.colors.m3onSurfaceVariant }
    }
    HoverHandler { id: hov; cursorShape: mi.dim ? Qt.ArrowCursor : Qt.PointingHandCursor }
    TapHandler { onTapped: { Sounds.play("tick"); mi.activated(); } }
}
