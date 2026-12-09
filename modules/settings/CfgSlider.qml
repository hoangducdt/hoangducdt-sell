import QtQuick
import qs.config

// A slider bound to one config key, saved as a whole number: CfgSlider { from…; to…; key: <setting>; def: <its default> }.
// def must equal the key's default in lib/defaults.js (tests/config-keys.test.js reads it here too).
ValueSlider {
    property string key
    property var def: 0
    value: Config.get(key, def)
    onMoved: v => Config.set(key, Math.round(v))
}
