import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

// One object level of a JSON settings file (AppCfg key `file`): booleans → switch, numbers and
// strings → text box, objects fold (nested JsonLevel), arrays/other → JSON text. Add / delete keys.
ColumnLayout {
    id: lvl
    property string file: "claude"
    property var path: []
    property var obj: ({})
    property int depth: 0
    Layout.fillWidth: true
    spacing: 4

    function update(fn: var): void {
        AppCfg.edit(lvl.file, t => {
            let root;
            try { root = JSON.parse(t || "{}"); } catch (e) { return t; }
            let o = root;
            for (const k of lvl.path) o = o[k];
            fn(o);
            return JSON.stringify(root, null, 2) + "\n";
        });
    }

    Repeater {
        model: Object.keys(lvl.obj)
        ColumnLayout {
            id: row
            required property string modelData
            readonly property var v: lvl.obj[modelData]
            readonly property string type: v === null ? "null" : Array.isArray(v) ? "array" : typeof v
            property bool expanded: lvl.depth === 0 && row.type === "object" && Object.keys(v).length <= 6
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
                    IconButton { visible: row.type === "object"; icon: row.expanded ? "expand_more" : "chevron_right"; padding: 2; onClicked: row.expanded = !row.expanded }
                    StyledText {
                        text: row.modelData + (row.type === "object" ? "  {" + Object.keys(row.v).length + "}" : "")
                        font.family: Theme.monoFamily; font.weight: Font.DemiBold
                        Layout.preferredWidth: Math.min(implicitWidth, 300); elide: Text.ElideRight
                    }
                    Item { Layout.fillWidth: true; visible: row.type === "boolean" || row.type === "object" }
                    StyledSwitch {
                        visible: row.type === "boolean"
                        checked: row.v === true
                        onToggled: { const k = row.modelData, c = checked; lvl.update(o => o[k] = c); }
                    }
                    TextBox {
                        visible: row.type !== "boolean" && row.type !== "object"
                        Layout.fillWidth: true
                        boxWidth: 120
                        text: row.type === "string" ? row.v : JSON.stringify(row.v)
                        onCommitted: t => {
                            const k = row.modelData;
                            let nv = t;
                            if (row.type !== "string") { try { nv = JSON.parse(t); } catch (e) { return; } }
                            if (JSON.stringify(nv) !== JSON.stringify(row.v)) lvl.update(o => o[k] = nv);
                        }
                    }
                    IconButton { icon: "delete"; padding: 4; onClicked: { const k = row.modelData; lvl.update(o => delete o[k]); } }
                }
            }
            Loader {
                Layout.fillWidth: true
                Layout.leftMargin: 20      // nested level indented (margins on the loaded item are ignored)
                active: row.type === "object" && row.expanded
                visible: active
                source: active ? "JsonLevel.qml" : ""
                onLoaded: {
                    item.file = lvl.file;
                    item.path = lvl.path.concat([row.modelData]);
                    item.obj = Qt.binding(() => row.v);
                    item.depth = lvl.depth + 1;
                }
            }
        }
    }
    RowLayout {
        Layout.fillWidth: true
        spacing: 6
        TextBox { id: nk; boxWidth: 160; placeholder: I18n.tr("+ khoá mới") }
        TextBox { id: nv; Layout.fillWidth: true; boxWidth: 120; placeholder: I18n.tr("giá trị (JSON: true, 3, \"chữ\", {…})") }
        Chip {
            text: I18n.tr("Thêm"); icon: "add"
            onClicked: {
                const k = nk.text.trim();
                if (!k) return;
                let v = nv.text.trim();
                try { v = JSON.parse(v); } catch (e) { /* plain text → string */ }
                lvl.update(o => o[k] = v);
                nk.text = ""; nv.text = "";
            }
        }
    }
}
