import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

// 6.22: stopwatch — start / pause, lap (total and split), reset (services/Stopwatch.qml).
ColumnLayout {
    spacing: Theme.spacing.normal

    StyledText {
        Layout.alignment: Qt.AlignHCenter
        text: Stopwatch.fmt(Stopwatch.elapsed)
        font.pixelSize: 44
        font.weight: Font.DemiBold
        font.features: { "tnum": 1 }
    }
    RowLayout {
        Layout.alignment: Qt.AlignHCenter
        spacing: Theme.spacing.small
        IconButton { icon: Stopwatch.state.running ? "pause" : "play_arrow"; type: "filled"; padding: 10; tooltip: Stopwatch.state.running ? I18n.tr("Tạm dừng") : I18n.tr("Bắt đầu"); onClicked: Stopwatch.toggle() }
        IconButton { icon: "flag"; type: "tonal"; padding: 10; disabled: !Stopwatch.state.running; tooltip: I18n.tr("Vòng"); onClicked: Stopwatch.lap() }
        IconButton { icon: "restart_alt"; type: "tonal"; padding: 10; disabled: Stopwatch.state.running || Stopwatch.elapsed === 0; tooltip: I18n.tr("Đặt lại"); onClicked: Stopwatch.reset() }
    }
    Repeater {
        model: Stopwatch.state.laps
        RowLayout {
            required property var modelData
            Layout.fillWidth: true
            StyledText { text: I18n.tr("Vòng %1").arg(modelData.n); color: Theme.colors.m3onSurfaceVariant; Layout.fillWidth: true }
            StyledText { text: "+" + Stopwatch.fmt(modelData.split); color: Theme.colors.m3onSurfaceVariant; font.features: { "tnum": 1 } }
            StyledText { text: Stopwatch.fmt(modelData.total); font.features: { "tnum": 1 } }
        }
    }
}
