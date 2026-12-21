import QtQuick
import qs.config

ValueSlider {
    property string key
    property var def: 0
    value: Config.get(key, def)
    onMoved: v => Config.set(key, Math.round(v))
}
