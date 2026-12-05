import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/lotus.js" as LO

// A Lotus list (lib/lotus.js LISTS): macros / custom keymap (Key → Value) or app rules (app + mode
// + timings). Each row edits in place; + adds one, the bin removes it.
ColumnLayout {
    id: root
    property string list: "macro"            // macro | keymap | apps
    property string keyHint: ""
    property string valueHint: ""
    readonly property var items: Fcitx.lists[list] ?? []
    readonly property bool apps: list === "apps"
    function put(i: int, field: string, v: string): void {
        const l = items.map(x => Object.assign({}, x));
        l[i][field] = v;
        Fcitx.setList(list, l);
    }
    function add(): void {
        const blank = apps ? { App: "", Mode: "1", CommitInterval: "0", BackspaceInterval: "0", PostDelay: "0" } : { Key: "", Value: "" };
        Fcitx.setList(list, items.concat([blank]));
    }
    function remove(i: int): void { Fcitx.setList(list, items.filter((x, k) => k !== i)); }

    Layout.fillWidth: true
    spacing: Theme.spacing.small

    StyledText { visible: root.items.length === 0; text: I18n.tr("Chưa có dòng nào."); size: "small"; color: Theme.colors.m3outline }
    Repeater {
        model: root.items
        StyledRect {
            id: row
            required property var modelData
            required property int index
            Layout.fillWidth: true
            implicitHeight: rc.implicitHeight + Theme.padding.normal * 2
            radius: Theme.rounding.normal
            color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
            ColumnLayout {
                id: rc
                anchors.left: parent.left; anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter
                anchors.leftMargin: Theme.padding.large; anchors.rightMargin: Theme.padding.normal
                spacing: Theme.spacing.small
                RowLayout {
                    Layout.fillWidth: true
                    spacing: Theme.spacing.small
                    TextBox { boxWidth: root.apps ? 220 : 140; placeholder: root.apps ? I18n.tr("Ứng dụng (vd: firefox)") : root.keyHint
                        text: root.apps ? (row.modelData.App ?? "") : (row.modelData.Key ?? "")
                        onCommitted: t => root.put(row.index, root.apps ? "App" : "Key", t.trim()) }
                    MaterialIcon { visible: !root.apps; icon: "arrow_forward"; color: Theme.colors.m3outline }
                    TextBox { visible: !root.apps; Layout.fillWidth: true; boxWidth: 260; placeholder: root.valueHint
                        text: row.modelData.Value ?? ""
                        onCommitted: t => root.put(row.index, "Value", t) }
                    Item { Layout.fillWidth: true; visible: root.apps }
                    IconButton { icon: "delete"; padding: 4; onClicked: root.remove(row.index) }
                }
                // app rules: the mode for that app, and its timings (0 = the default ones)
                Flow {
                    visible: root.apps
                    Layout.fillWidth: true
                    spacing: 6
                    Repeater {
                        model: root.apps ? LO.MODES : []
                        Chip {
                            required property var modelData
                            required property int index
                            text: I18n.tr(modelData.label)
                            selected: String(row.modelData.Mode ?? "") === String(index)
                            onClicked: root.put(row.index, "Mode", String(index))
                        }
                    }
                }
                RowLayout {
                    visible: root.apps
                    spacing: Theme.spacing.small
                    Repeater {
                        model: root.apps ? [["CommitInterval", I18n.tr("gửi chữ")], ["BackspaceInterval", I18n.tr("xoá lùi")], ["PostDelay", I18n.tr("chờ sau")]] : []
                        RowLayout {
                            required property var modelData
                            spacing: 4
                            StyledText { text: modelData[1]; size: "small"; color: Theme.colors.m3onSurfaceVariant }
                            TextBox { boxWidth: 60; text: row.modelData[modelData[0]] ?? "0"; onCommitted: t => root.put(row.index, modelData[0], String(parseInt(t) || 0)) }
                            StyledText { text: "ms"; size: "small"; color: Theme.colors.m3outline }
                        }
                    }
                }
            }
        }
    }
    Chip { text: I18n.tr("Thêm dòng"); icon: "add"; onClicked: root.add() }
}
