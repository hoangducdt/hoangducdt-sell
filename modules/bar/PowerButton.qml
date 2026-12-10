import QtQuick
import qs.theme
import qs.services
import qs.components

IconButton {
    required property string screenName

    icon: "power_settings_new"
    tooltip: I18n.tr("Tắt máy, khởi động lại, ngủ…")
    fallback: "⏻"
    type: "tonal"
    padding: 3
    iconSize: Theme.barFor(screenName).iconSize
    onClicked: ShellState.toggle("session", screenName)
}
