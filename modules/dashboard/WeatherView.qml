import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components

ColumnLayout {
    id: root

    property bool compact: false
    property bool active: true
    readonly property bool want: visible && active
    property bool held: false
    function syncHold(): void {
        if (want && !held) { held = true; Weather.acquire(); }
        else if (!want && held) { held = false; Weather.release(); }
    }
    onWantChanged: syncHold()
    Component.onCompleted: syncHold()
    Component.onDestruction: if (held) Weather.release()
    spacing: Theme.spacing.normal

    StyledText {
        visible: !Weather.city
        Layout.fillWidth: true
        wrapMode: Text.Wrap
        text: I18n.tr("Đặt thành phố trong Cài đặt → Chung → Thời tiết")
        color: Theme.colors.m3onSurfaceVariant
    }
    StyledText { visible: Weather.error !== ""; text: Weather.error; color: Theme.colors.m3error }

    RowLayout {
        visible: !!Weather.forecast
        spacing: Theme.spacing.large
        MaterialIcon { icon: Weather.forecast?.icon ?? "cloud"; fill: 1; font.pixelSize: root.compact ? 44 : 64; color: Theme.colors.m3primary }
        ColumnLayout {
            spacing: 0
            StyledText { text: (Weather.forecast?.temp ?? "–") + Weather.unitLabel; size: "extraLarge"; font.weight: Font.Bold }
            StyledText { text: I18n.tr(Weather.forecast?.label ?? ""); color: Theme.colors.m3onSurfaceVariant }
            StyledText { text: Weather.place; size: "small"; color: Theme.colors.m3outline }
        }
        ColumnLayout {
            visible: !root.compact
            spacing: 2
            StyledText { text: I18n.tr("Độ ẩm ") + (Weather.forecast?.humidity ?? "–") + "%"; size: "small" }
            StyledText { text: I18n.tr("Gió ") + Math.round(Weather.forecast?.wind ?? 0) + " km/h"; size: "small" }
        }
    }

    RowLayout {
        visible: !root.compact && !!Weather.forecast
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        Repeater {
            model: Weather.forecast?.days ?? []
            StyledRect {
                required property var modelData
                Layout.fillWidth: true
                implicitHeight: 110
                radius: Theme.rounding.large
                color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
                ColumnLayout {
                    anchors.centerIn: parent
                    spacing: 2
                    StyledText { Layout.alignment: Qt.AlignHCenter; text: ["CN", "T2", "T3", "T4", "T5", "T6", "T7"][new Date(parent.parent.modelData.date).getDay()]; size: "small"; color: Theme.colors.m3onSurfaceVariant }
                    MaterialIcon { Layout.alignment: Qt.AlignHCenter; icon: parent.parent.modelData.icon; fill: 1; color: Theme.colors.m3primary }
                    StyledText { Layout.alignment: Qt.AlignHCenter; text: parent.parent.modelData.max + "° / " + parent.parent.modelData.min + "°"; size: "small" }
                }
            }
        }
    }
}
