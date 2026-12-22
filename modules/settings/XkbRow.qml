import QtQuick
import qs.services
import "../../lib/xkbopts.js" as X

SettingRow {
    id: root
    property string group
    property string options: ""
    ChipPicker {
        options: X.GROUPS[root.group].map(o => ({ value: o.value, label: I18n.tr(o.label), icon: "keyboard" }))
        value: X.get(root.options, root.group)
        onPicked: v => NiriConf.set("input.keyboard.options", X.set(root.options, root.group, v))
    }
}
