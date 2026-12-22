import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/kdl.js" as K

ColumnLayout {
    id: tree
    property string file: "input"
    property var root: []
    property bool expandAll: false
    readonly property var nodes: {
        const t = NiriCfg.tree(file);
        if (!root.length) return t;
        const n = K.find(t, root);
        return n ? n.children : [];
    }
    spacing: 4
    Layout.fillWidth: true

    StyledText {
        visible: NiriCfg.text(tree.file) === "" && !NiriCfg.absent(tree.file)
        text: I18n.tr("Không đọc được ~/.config/niri/") + (NiriCfg.files[tree.file] ?? "")
        color: Theme.colors.m3error; size: "small"
    }
    MissingCfg { file: tree.file }
    NiriLevel { visible: !NiriCfg.absent(tree.file); file: tree.file; expandAll: tree.expandAll; path: tree.root; list: tree.nodes; depth: 0 }
    StyledText {
        visible: text !== ""
        Layout.fillWidth: true
        wrapMode: Text.Wrap
        text: NiriCfg.said(tree.file)
        size: "small"
        color: NiriCfg.messageOk ? Theme.colors.m3primary : Theme.colors.m3error
    }
}
