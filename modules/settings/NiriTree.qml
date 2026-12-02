import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/kdl.js" as K

// Editable view of one niri config file (NiriCfg key), from `root` (a node path, [] = whole file).
// Each option: name · value (Enter saves) · delete. Blocks fold; every block ends with an
// "add option" box ("name value", e.g. `accel-speed 0.2` or `tap`).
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
        visible: NiriCfg.text(tree.file) === ""
        text: I18n.tr("Không đọc được ~/.config/niri/") + (NiriCfg.files[tree.file] ?? "")
        color: Theme.colors.m3error; size: "small"
    }
    NiriLevel { file: tree.file; expandAll: tree.expandAll; path: tree.root; list: tree.nodes; depth: 0 }
    StyledText {
        visible: NiriCfg.message !== ""
        Layout.fillWidth: true
        wrapMode: Text.Wrap
        text: NiriCfg.message
        size: "small"
        color: NiriCfg.messageOk ? Theme.colors.m3primary : Theme.colors.m3error
    }
}
