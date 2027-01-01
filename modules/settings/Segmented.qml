import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

Row {
    id: root

    property var options: []
    property var value
    signal picked(var value)

    spacing: 2
    Repeater {
        model: root.options
        StyledRect {
            id: seg
            required property var modelData
            required property int index
            readonly property var val: typeof modelData === "object" ? modelData.value : modelData
            readonly property bool sel: root.value === val
            readonly property bool off: typeof modelData === "object" && modelData.disabled === true
            opacity: off ? 0.38 : 1
            implicitWidth: lbl.implicitWidth + Theme.padding.large * 2
            implicitHeight: 34
            topLeftRadius: index === 0 ? Theme.rounding.full : Theme.rounding.small / 2
            bottomLeftRadius: topLeftRadius
            topRightRadius: index === root.options.length - 1 ? Theme.rounding.full : Theme.rounding.small / 2
            bottomRightRadius: topRightRadius
            color: sel ? Theme.colors.m3primary : Theme.tint(Theme.colors.m3surfaceContainerHighest)
            StyledText {
                id: lbl
                anchors.centerIn: parent
                text: I18n.tr(String(typeof seg.modelData === "object" ? seg.modelData.label : seg.modelData))
                size: "small"
                font.weight: seg.sel ? Font.Bold : Font.Normal
                color: seg.sel ? Theme.colors.m3onPrimary : Theme.colors.m3onSurface
            }
            StateLayer {
                enabled: !seg.off
                says: lbl.text
                role: Accessible.RadioButton
                checked: seg.sel
                onActivated: {
                    Sounds.play("tick");
                    root.picked(seg.val);
                }
            }
        }
    }
}
