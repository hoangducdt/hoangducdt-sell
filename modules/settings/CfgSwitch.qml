import QtQuick
import qs.config
import qs.components

StyledSwitch {
    property string key
    property var def: false
    checked: Config.get(key, def)
    onToggled: Config.set(key, checked)
}
