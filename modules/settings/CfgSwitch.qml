import QtQuick
import qs.config
import qs.components

// A switch bound to one config key (read and written there): CfgSwitch { key: <setting>; def: <its default> }.
// def must equal the key's default in lib/defaults.js (tests/config-keys.test.js reads it here too).
StyledSwitch {
    property string key
    property var def: false
    checked: Config.get(key, def)
    onToggled: Config.set(key, checked)
}
