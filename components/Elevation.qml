import QtQuick
import QtQuick.Effects
import qs.theme

MultiEffect {
    shadowEnabled: true
    shadowColor: Qt.alpha("#000000", Theme.shadow.opacity)
    shadowBlur: Math.min(1, Theme.shadow.blur / 32)
    shadowVerticalOffset: 4
    autoPaddingEnabled: true
}
