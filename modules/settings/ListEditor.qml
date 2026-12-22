import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

ColumnLayout {
    id: root
    property var values: []
    property string placeholder: I18n.tr("+ thêm")
    property color chipColor: Theme.tint(Theme.colors.m3secondaryContainer)
    property var accepts: v => true
    property bool refused: false
    signal edited(var list)
    Layout.fillWidth: true
    spacing: 6
    Flow {
        Layout.fillWidth: true
        spacing: 6
        visible: root.values.length > 0
        Repeater {
            model: root.values
            StyledRect {
                id: chip
                required property var modelData
                required property int index
                implicitWidth: cr.implicitWidth + 16
                implicitHeight: 30
                radius: Theme.rounding.full
                color: root.chipColor
                RowLayout {
                    id: cr
                    anchors.centerIn: parent
                    spacing: 2
                    StyledText { text: String(chip.modelData); size: "small"; font.family: Theme.monoFamily }
                    IconButton { icon: "close"; padding: 0; iconSize: 14; onClicked: root.edited(root.values.filter((_, i) => i !== chip.index)) }
                }
            }
        }
    }
    RowLayout {
        Layout.fillWidth: true
        TextBox {
            id: box
            Layout.fillWidth: true
            boxWidth: 200
            placeholder: root.placeholder
            onCommitted: t => {
                const v = t.trim();
                root.refused = v !== "" && !root.accepts(v);
                if (root.refused) return;
                if (v && root.values.indexOf(v) < 0) root.edited(root.values.concat([v]));
                box.text = "";
            }
        }
    }
}
