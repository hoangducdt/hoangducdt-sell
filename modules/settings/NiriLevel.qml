import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/kdl.js" as K

// One block level of NiriTree: its options (nested blocks load NiriLevel again), then an add box.
ColumnLayout {
    id: lvl
    property string file: ""
    property bool expandAll: false
    property var path: []
    property var list: []
    property int depth: 0
    Layout.fillWidth: true
    spacing: 4
    Repeater {
        model: lvl.list
        ColumnLayout {
            id: opt
            required property var modelData
            required property int index
            // index among same-named siblings (window-rule, proportion…)
            readonly property int dup: lvl.list.slice(0, index).filter(n => n.name === modelData.name).length
            readonly property var myPath: lvl.path.concat([[modelData.name, dup]])
            readonly property bool block: modelData.open >= 0
            property bool expanded: lvl.expandAll || lvl.depth === 0 && modelData.children.length <= 6
            Layout.fillWidth: true
            spacing: 4
            StyledRect {
                Layout.fillWidth: true
                implicitHeight: 40
                radius: Theme.rounding.small
                color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
                RowLayout {
                    anchors.fill: parent
                    anchors.leftMargin: 8
                    anchors.rightMargin: 4
                    spacing: 6
                    IconButton {
                        visible: opt.block
                        icon: opt.expanded ? "expand_more" : "chevron_right"
                        padding: 2
                        onClicked: opt.expanded = !opt.expanded
                    }
                    StyledText {
                        text: opt.modelData.name + (opt.block ? "  {" + opt.modelData.children.length + "}" : "")
                        font.family: Theme.monoFamily
                        font.weight: Font.DemiBold
                        Layout.preferredWidth: Math.min(implicitWidth, 260)
                        elide: Text.ElideRight
                    }
                    TextBox {
                        Layout.fillWidth: true
                        boxWidth: 120
                        text: K.valueText(opt.modelData)
                        placeholder: opt.block ? "" : I18n.tr("(bật)")
                        onCommitted: t => { if (t !== K.valueText(opt.modelData)) NiriCfg.setValue(lvl.file, opt.myPath, t); }
                    }
                    IconButton { icon: "delete"; padding: 4; onClicked: NiriCfg.remove(lvl.file, opt.myPath) }
                }
            }
            Loader {
                Layout.fillWidth: true
                Layout.leftMargin: 20      // nested level indented (margins on the loaded item are ignored)
                active: opt.block && opt.expanded
                visible: active
                source: active ? "NiriLevel.qml" : ""
                onLoaded: {
                    item.file = Qt.binding(() => lvl.file);
                    item.expandAll = Qt.binding(() => lvl.expandAll);
                    item.path = Qt.binding(() => opt.myPath);
                    item.list = Qt.binding(() => opt.modelData.children);
                    item.depth = lvl.depth + 1;
                }
            }
        }
    }
    RowLayout {
        Layout.fillWidth: true
        spacing: 6
        TextBox { id: addBox; Layout.fillWidth: true; boxWidth: 160; placeholder: I18n.tr("+ thêm tuỳ chọn (vd: accel-speed 0.2)") }
        Chip {
            text: I18n.tr("Thêm"); icon: "add"
            onClicked: { const l = addBox.text.trim(); if (l) { NiriCfg.add(lvl.file, lvl.path, l); addBox.text = ""; } }
        }
    }
    }
